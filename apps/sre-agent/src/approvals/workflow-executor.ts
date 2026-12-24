import type { GcpHttp } from '../gcp/http.js';
import type { RunbookId } from '../llm/catalogue.js';
import type { ActionRecord } from '../policy/engine.js';

// Exécution d'un runbook par son workflow Cloud Workflows (ADR 0021, lot 5). Le catalogue est fermé : un runbook
// sans workflow ici ne s'exécute pas. Le workflow revérifie lui-même la cible, les paramètres et l'interrupteur,
// puis agit avec le compte sre-remediation-sa : l'agent n'a aucun droit de modification sur l'application.

export const WORKFLOWS: Partial<Record<RunbookId, string>> = {
  rollback_cloud_run: 'sre-cloud-run-rollback',
  scale_cloud_run: 'sre-cloud-run-scale',
  restore_cloud_run_config: 'sre-cloud-run-restore',
  restart_cloud_run: 'sre-cloud-run-restart',
  // Même workflow que scale_cloud_run : il revérifie les bornes ; « à la baisse seulement » est vérifié par le moteur
  limit_cloud_run_instances: 'sre-cloud-run-scale',
  run_cloud_run_job: 'sre-cloud-run-job',
  cloud_sql_scale: 'sre-cloud-sql-scale',
};

export interface ExecutionResult {
  /** succeeded : le workflow a fini sans erreur ; failed : erreur ; running : toujours en cours au délai. */
  state: 'succeeded' | 'failed' | 'running';
  /** Compte rendu court du workflow (pas de donnée de personne : noms de services, révisions, nombres). */
  detail: string;
  /** Fin de l'exécution, si le workflow l'indique (reprise par le balayage). */
  endedAt?: Date;
}

export interface Executor {
  canExecute(runbook: RunbookId): boolean;
  /**
   * Lance le workflow et attend sa fin jusqu'au délai. `onStarted` reçoit le nom de l'exécution dès sa création,
   * pour l'enregistrer : si l'agent s'arrête avant la fin, le balayage de vérification la retrouve.
   */
  execute(action: ActionRecord, deadlineMs: number, onStarted?: (executionName: string) => Promise<void>): Promise<ExecutionResult>;
  /** État d'une exécution déjà lancée (balayage). */
  status(executionName: string, signal: AbortSignal): Promise<ExecutionResult>;
}

interface Execution {
  name?: string;
  state?: string;
  result?: string;
  endTime?: string;
  error?: { payload?: string; context?: string };
}

const EXECUTION_NAME = /^projects\/[a-z0-9-]+\/locations\/[a-z0-9-]+\/workflows\/sre-[a-z0-9-]+\/executions\/[A-Za-z0-9_-]+$/;

export class WorkflowExecutor implements Executor {
  constructor(
    private readonly http: GcpHttp,
    private readonly projectId: string,
    private readonly region: string,
    private readonly sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
    private readonly now: () => number = () => Date.now(),
  ) {}

  canExecute(runbook: RunbookId): boolean {
    return WORKFLOWS[runbook] !== undefined;
  }

  async execute(
    action: ActionRecord,
    deadlineMs: number,
    onStarted?: (executionName: string) => Promise<void>,
  ): Promise<ExecutionResult> {
    const workflow = WORKFLOWS[action.runbook];
    if (!workflow) return { state: 'failed', detail: 'runbook_without_workflow' };
    const deadline = this.now() + deadlineMs;
    const signal = AbortSignal.timeout(deadlineMs);
    const argument = JSON.stringify({
      action_id: action.id,
      incident_id: action.incidentId,
      target: action.target,
      parameters: action.parameters ?? {},
    });
    let execution = (await this.http.post(
      `https://workflowexecutions.googleapis.com/v1/projects/${this.projectId}/locations/${this.region}/workflows/${workflow}/executions`,
      { argument },
      signal,
    )) as Execution;
    const name = execution.name ?? '';
    const pending = { state: 'running' as const, detail: `execution_${name.split('/').pop() ?? '?'}` };
    // Workflow lancé : une erreur ensuite (enregistrement du nom, lecture de l'état) ne prouve pas un échec. On
    // rend « en cours » : le balayage de vérification relira l'exécution et tranchera.
    try {
      if (name && onStarted) await onStarted(name);
      while (execution.state === 'ACTIVE' || execution.state === 'QUEUED' || execution.state === undefined) {
        if (this.now() >= deadline || !name) return pending;
        await this.sleep(3_000);
        execution = (await this.http.get(`https://workflowexecutions.googleapis.com/v1/${name}`, signal)) as Execution;
      }
    } catch {
      return { ...pending, detail: `${pending.detail}_unread` };
    }
    return outcome(execution);
  }

  async status(executionName: string, signal: AbortSignal): Promise<ExecutionResult> {
    // Nom relu dans Firestore : seul un nom d'exécution d'un workflow sre-* est interrogé
    if (!EXECUTION_NAME.test(executionName)) return { state: 'failed', detail: 'execution_name_invalid' };
    const execution = (await this.http.get(`https://workflowexecutions.googleapis.com/v1/${executionName}`, signal)) as Execution;
    if (execution.state === 'ACTIVE' || execution.state === 'QUEUED' || execution.state === undefined) {
      return { state: 'running', detail: `execution_${executionName.split('/').pop() ?? '?'}` };
    }
    return outcome(execution);
  }
}

function outcome(execution: Execution): ExecutionResult {
  const ended = execution.endTime ? new Date(execution.endTime) : undefined;
  const endedAt = ended && Number.isFinite(ended.getTime()) ? ended : undefined;
  if (execution.state === 'SUCCEEDED') return { state: 'succeeded', detail: (execution.result ?? '').slice(0, 400), endedAt };
  return { state: 'failed', detail: `${execution.state ?? '?'} ${execution.error?.payload ?? ''}`.slice(0, 400), endedAt };
}
