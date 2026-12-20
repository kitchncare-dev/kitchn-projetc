import type { IncidentRecord, DiagnosisStatus } from '../incidents/incident.js';
import type { DiagnosisRecord, IncidentRepository } from '../incidents/repository.js';
import { describeCatalogue, type TargetAllowlist } from '../llm/catalogue.js';
import { validateProposal, type ModelProposal } from '../llm/schemas.js';
import type { DiagnosisModel, ModelUsage } from '../llm/vertex-gemini.js';
import type { Logger } from '../observability/logger.js';
import type { Decider, Decision } from '../policy/decider.js';
import type { CloudSqlState, Collectors, MetricSeries, RequestLogGroup, Revision, SystemLog } from './collectors.js';
import { findPersonalData } from './privacy.js';

// Diagnostic d'un incident par le modèle (lot 3). Le modèle PROPOSE ; le moteur de règles (lot 4) DÉCIDE
// (refus, approbation requise ou autorisé) ; rien n'est exécuté avant le lot 5. La proposition et la décision
// sont enregistrées dans Firestore (diagnostics/{id}) et dans les journaux.
// Toute erreur donne un statut, jamais une exception : l'incident est déjà enregistré et le message accusé.

export interface DiagnoserOptions {
  env: string;
  /** Région des services Cloud Run surveillés. */
  appRegion: string;
  targets: TargetAllowlist;
  /** Budget total (collecte, appel, nouvelle tentative). */
  budgetMs: number;
  dailyMaxCalls: number;
  dailyMaxTokens: number;
  /** Fenêtre d'observation avant l'incident. */
  lookbackMinutes: number;
}

export interface DiagnosisContext {
  incident_id: string;
  environment: string;
  alert: {
    policy: string | null;
    condition: string | null;
    severity: string | null;
    summary: string | null;
    documentation: string | null;
    resource_type: string | null;
    opened_at: string;
    reopen_count: number;
  };
  service: string | null;
  cloud_sql_instance: string | null;
  recent_deployments: Revision[];
  request_counts: MetricSeries[];
  request_logs: RequestLogGroup[];
  system_logs: SystemLog[];
  cloud_sql: CloudSqlState | null;
  incident_history: { opened_at: string; resolved_at: string | null; diagnosis_status: string | null }[];
  available_runbooks: object[];
  /** Sources qui n'ont pas répondu : le contexte est partiel. */
  context_gaps: string[];
}

export class Diagnoser {
  constructor(
    private readonly model: DiagnosisModel | null,
    private readonly collectors: Collectors,
    private readonly repository: IncidentRepository,
    private readonly logger: Logger,
    private readonly options: DiagnoserOptions,
    private readonly decider: Decider,
    private readonly now: () => Date = () => new Date(),
  ) {}

  async diagnose(incident: IncidentRecord): Promise<DiagnosisStatus> {
    const started = this.now();
    const deadline = AbortSignal.timeout(this.options.budgetMs);
    if (!this.model) return this.finish(incident, started, 'skipped_disabled', null, 'model_not_configured');

    const context = await this.buildContext(incident, deadline);
    const serialized = JSON.stringify(context);
    const found = findPersonalData(serialized);
    if (found) {
      this.logger.log('WARNING', 'diagnosis_skipped_pii', { incidentId: incident.id, pattern: found });
      return this.finish(incident, started, 'skipped_pii', null, `pattern_${found}`);
    }

    const knownRevisions = context.recent_deployments.map((r) => r.name);
    let lastReason = 'unknown';
    const usage: ModelUsage = { promptTokens: 0, outputTokens: 0, totalTokens: 0 };
    // Une tentative, plus une nouvelle tentative au plus
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const day = this.now().toISOString().slice(0, 10);
      const allowed = await this.repository.reserveModelCall(day, this.options.dailyMaxCalls, this.options.dailyMaxTokens);
      if (!allowed) return this.finish(incident, started, 'skipped_budget', null, 'daily_cap', usage);
      try {
        const response = await this.model.generate(context, deadline);
        addUsage(usage, response.usage);
        await this.repository.addModelTokens(day, response.usage.totalTokens);
        if (!response.ok) {
          lastReason = response.reason;
          continue;
        }
        const result = validateProposal(response.text, this.options.targets, knownRevisions);
        if (result.valid) {
          const decision = await this.decider.decide(incident, result.proposal, {
            revisions: context.recent_deployments,
            cloudSql: context.cloud_sql,
          });
          return this.finish(incident, started, 'done', result.proposal, 'ok', usage, context.context_gaps, decision);
        }
        lastReason = `invalid_${result.reason}`;
      } catch (error) {
        lastReason = deadline.aborted ? 'timeout' : error instanceof Error ? error.message.slice(0, 120) : 'error';
        if (deadline.aborted) break;
      }
    }
    const status: DiagnosisStatus = lastReason.startsWith('invalid_') ? 'invalid_output' : 'unavailable';
    return this.finish(incident, started, status, null, lastReason, usage, context.context_gaps);
  }

  /** Contexte construit champ par champ, à partir de valeurs choisies (ADR 0019). */
  async buildContext(incident: IncidentRecord, signal: AbortSignal): Promise<DiagnosisContext> {
    const project = incident.project ?? '';
    const service = this.cloudRunService(incident);
    const sqlInstance = this.cloudSqlInstance(incident);
    const until = this.now();
    const since = new Date(Math.min(incident.openedAt.getTime(), until.getTime()) - this.options.lookbackMinutes * 60_000);
    const gaps: string[] = [];
    const target = service ? { project, location: this.options.appRegion, service } : null;

    const [revisions, counts, logs, sql, history] = await Promise.allSettled([
      target ? this.collectors.revisions(target, signal) : Promise.resolve([]),
      target ? this.collectors.requestCounts(target, since, until, signal) : Promise.resolve([]),
      target ? this.collectors.logs(target, since, signal) : Promise.resolve({ requests: [], system: [] }),
      sqlInstance ? this.collectors.cloudSql(project, sqlInstance, signal) : Promise.resolve(null),
      this.repository.recentIncidents(incident.policyName, incident.id, 5),
    ]);
    const value = <T>(name: string, r: PromiseSettledResult<T>, fallback: T): T => {
      if (r.status === 'fulfilled') return r.value;
      gaps.push(name);
      return fallback;
    };

    const logResult = value('logging', logs, { requests: [], system: [] });
    return {
      incident_id: incident.id,
      environment: this.options.env,
      alert: {
        policy: incident.policyName,
        condition: incident.conditionName,
        severity: incident.severity,
        summary: incident.summary,
        documentation: incident.documentation,
        resource_type: incident.resourceType,
        opened_at: incident.openedAt.toISOString(),
        reopen_count: incident.reopenCount,
      },
      service,
      cloud_sql_instance: sqlInstance,
      recent_deployments: value('cloud_run', revisions, []),
      request_counts: value('monitoring', counts, []),
      request_logs: logResult.requests,
      system_logs: logResult.system,
      cloud_sql: value('cloud_sql', sql, null),
      incident_history: value('history', history, []).map((h) => ({
        opened_at: h.openedAt.toISOString(),
        resolved_at: h.resolvedAt?.toISOString() ?? null,
        diagnosis_status: h.diagnosisStatus,
      })),
      available_runbooks: describeCatalogue(this.options.targets),
      context_gaps: gaps,
    };
  }

  /** Service Cloud Run de l'alerte, seulement s'il figure dans la liste autorisée. */
  private cloudRunService(incident: IncidentRecord): string | null {
    const name = incident.resourceLabels.service_name;
    const known = [...this.options.targets.cloudRunServices, ...this.options.targets.readOnlyCloudRunServices];
    return name && known.includes(name) ? name : null;
  }

  /** Instance Cloud SQL (étiquette database_id « projet:instance »), seulement si elle est autorisée. */
  private cloudSqlInstance(incident: IncidentRecord): string | null {
    const id = incident.resourceLabels.database_id;
    const instance = id?.includes(':') ? id.split(':')[1] : id;
    return instance && this.options.targets.cloudSqlInstances.includes(instance) ? instance : null;
  }

  private async finish(
    incident: IncidentRecord,
    started: Date,
    status: DiagnosisStatus,
    proposal: ModelProposal | null,
    reason: string,
    usage: ModelUsage = { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
    contextGaps: string[] = [],
    decision: Decision = this.decider.noProposal(status),
  ): Promise<DiagnosisStatus> {
    const record: DiagnosisRecord = {
      incidentId: incident.id,
      model: this.model?.name ?? null,
      status,
      reason,
      proposal,
      decision,
      usage,
      contextGaps,
      durationMs: this.now().getTime() - started.getTime(),
      createdAt: this.now(),
    };
    await this.repository.recordDiagnosis(record);
    this.logger.log(status === 'done' ? 'INFO' : 'WARNING', 'diagnosis_recorded', {
      incidentId: incident.id,
      status,
      reason,
      diagnosis: proposal?.diagnosis ?? null,
      action: proposal?.action ?? null,
      target: proposal?.target ?? null,
      confidence: proposal?.confidence ?? null,
      decision: decision.outcome,
      rule: decision.rule,
      decisionReason: decision.reason,
      simulated: decision.simulated?.outcome ?? null,
      actionId: decision.actionId,
      policyVersion: decision.policyVersion,
      summary: proposal?.reasoning_summary ?? null,
      tokens: usage.totalTokens,
    });
    return status;
  }
}

function addUsage(total: ModelUsage, add: ModelUsage): void {
  total.promptTokens += add.promptTokens;
  total.outputTokens += add.outputTokens;
  total.totalTokens += add.totalTokens;
}
