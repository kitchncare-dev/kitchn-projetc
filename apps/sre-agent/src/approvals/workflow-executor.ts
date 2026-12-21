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
};

export interface ExecutionResult {
  /** succeeded : le workflow a fini sans erreur ; failed : erreur ; running : toujours en cours au délai. */
  state: 'succeeded' | 'failed' | 'running';
  /** Compte rendu court du workflow (pas de donnée de personne : noms de services, révisions, nombres). */
  detail: string;
}

export interface Executor {
  canExecute(runbook: RunbookId): boolean;
  execute(action: ActionRecord, deadlineMs: number): Promise<ExecutionResult>;
}

interface Execution {
  name?: string;
  state?: string;
  result?: string;
  error?: { payload?: string; context?: string };
}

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

  async execute(action: ActionRecord, deadlineMs: number): Promise<ExecutionResult> {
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
    while (execution.state === 'ACTIVE' || execution.state === 'QUEUED' || execution.state === undefined) {
      if (this.now() >= deadline || !name) return { state: 'running', detail: `execution_${name.split('/').pop() ?? '?'}` };
      await this.sleep(3_000);
      execution = (await this.http.get(`https://workflowexecutions.googleapis.com/v1/${name}`, signal)) as Execution;
    }
    if (execution.state === 'SUCCEEDED') return { state: 'succeeded', detail: (execution.result ?? '').slice(0, 400) };
    return { state: 'failed', detail: `${execution.state ?? '?'} ${execution.error?.payload ?? ''}`.slice(0, 400) };
  }
}
