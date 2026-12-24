import type { IncidentRecord, DiagnosisStatus } from '../incidents/incident.js';
import type { DiagnosisRecord, IncidentRepository } from '../incidents/repository.js';
import { describeCatalogue, type TargetAllowlist } from '../llm/catalogue.js';
import { validateProposal, type ModelProposal } from '../llm/schemas.js';
import type { DiagnosisModel, ModelUsage } from '../llm/vertex-gemini.js';
import type { Notifier } from '../notify/bridge-notifier.js';
import { diagnosisMessage } from '../notify/messages.js';
import type { Logger } from '../observability/logger.js';
import type { Decider, Decision } from '../policy/decider.js';
import type { ApplicationLog, MetricSeries, RequestLogGroup, Revision, SystemLog } from './collectors.js';
import type { Collectors } from './collectors.js';
import { componentsOf, resolveComponents, type ComponentMap, type ResolvedComponent } from './components.js';
import { ComponentReader, FactStore, InvestigationTools, type ToolCallRecord } from './investigation.js';
import { findPersonalData } from './privacy.js';

// Diagnostic d'un incident par le modèle (lot 3, enrichi au lot 3 bis). Le modèle PROPOSE ; le moteur de règles
// (lot 4) DÉCIDE (refus, approbation requise ou autorisé) ; une action n'est exécutée qu'après approbation sur
// Telegram (src/approvals, lot 5). La proposition et la décision sont enregistrées dans Firestore
// (diagnostics/{id}) et dans les journaux, puis envoyées au propriétaire sur Telegram.
// Toute erreur donne un statut, jamais une exception : l'incident est déjà enregistré et le message accusé.

export interface DiagnoserOptions {
  env: string;
  /** Région des services Cloud Run et de Redis surveillés. */
  appRegion: string;
  targets: TargetAllowlist;
  /** Composants de l'application (policies/components.yaml). */
  components: ComponentMap;
  /** Budget total (collecte, enquête, appel, nouvelle tentative). */
  budgetMs: number;
  dailyMaxCalls: number;
  dailyMaxTokens: number;
  /** Fenêtre d'observation avant l'incident (5 h en service). */
  lookbackMinutes: number;
  /** Appels d'outils d'enquête permis au modèle par diagnostic (0 : aucun). */
  maxToolCalls: number;
  /** Temps gardé pour la réponse finale : plus d'enquête en dessous. */
  toolReserveMs: number;
  /** Envoi du diagnostic et de la décision au propriétaire (Telegram, par le pont). Absent : journaux seulement. */
  notifier?: Notifier;
}

export interface ComponentContext {
  id: string;
  kind: string;
  name: string;
  role: ResolvedComponent['role'];
  config: object | null;
  revisions?: Revision[];
  request_counts?: MetricSeries[];
  request_logs?: RequestLogGroup[];
  system_logs?: SystemLog[];
  /** Erreurs de l'application, texte masqué (ADR 0019, décision du 2026-12-20). */
  application_errors?: ApplicationLog[];
  /** Dernière configuration validée du service (restore_cloud_run_config) ; null : aucune enregistrée. */
  reference_config?: ReferenceConfig | null;
}

export interface ReferenceConfig {
  ingress: string;
  min_instances: number;
  max_instances: number;
  captured_at: string;
  captured_by: 'auto' | 'owner';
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
    resource_labels: Record<string, string>;
    opened_at: string;
    reopen_count: number;
  };
  window: { since: string; until: string; hours: number };
  components: ComponentContext[];
  incident_history: { opened_at: string; resolved_at: string | null; diagnosis_status: string | null }[];
  available_runbooks: object[];
  /** Sources qui n'ont pas répondu (« composant:source ») : le contexte est partiel. */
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

    const facts = new FactStore();
    const reader = new ComponentReader(this.collectors, incident.project ?? '', this.options.appRegion, facts);
    const context = await this.buildContext(incident, deadline, reader);
    // Contrôle final avant l'envoi : le contexte entier, après masquage des journaux
    const found = findPersonalData(JSON.stringify(context));
    if (found) {
      this.logger.log('WARNING', 'diagnosis_skipped_pii', { incidentId: incident.id, pattern: found });
      return this.finish(incident, started, 'skipped_pii', null, `pattern_${found}`);
    }

    const tools = new InvestigationTools(reader, componentsOf(this.options.components, this.options.env), {
      maxCalls: this.options.maxToolCalls,
      deadlineAt: started.getTime() + this.options.budgetMs,
      reserveMs: this.options.toolReserveMs,
      now: this.now,
    });
    let lastReason = 'unknown';
    const usage: ModelUsage = { promptTokens: 0, outputTokens: 0, totalTokens: 0 };
    // Une tentative, plus une nouvelle tentative au plus. L'enquête n'a lieu qu'à la première : la seconde
    // ne refait pas tous les appels d'outils.
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const day = this.now().toISOString().slice(0, 10);
      // Une réservation par tentative, tours d'enquête compris ; tous les jetons sont comptés
      const allowed = await this.repository.reserveModelCall(day, this.options.dailyMaxCalls, this.options.dailyMaxTokens);
      if (!allowed) return this.finish(incident, started, 'skipped_budget', null, 'daily_cap', usage, context.context_gaps, tools.calls);
      try {
        const response = await this.model.generate(context, deadline, attempt === 1 ? tools : undefined);
        addUsage(usage, response.usage);
        await this.repository.addModelTokens(day, response.usage.totalTokens);
        if (!response.ok) {
          lastReason = response.reason;
          this.attemptFailed(incident, attempt, lastReason, tools.calls.length);
          continue;
        }
        // Les révisions lues par un outil sont connues autant que celles du contexte initial
        const result = validateProposal(response.text, this.options.targets, facts.knownRevisions());
        if (result.valid) {
          const target = result.proposal.target;
          const restoring = result.proposal.action === 'restore_cloud_run_config' && target !== null;
          const decision = await this.decider.decide(incident, result.proposal, {
            revisions: (target ? facts.revisions.get(target) : undefined) ?? [],
            cloudSql: (target ? facts.cloudSql.get(target) : undefined) ?? null,
            job: (target ? facts.jobs.get(target) : undefined) ?? null,
            currentSettings: (target ? facts.cloudRunSettings.get(target) : undefined) ?? null,
            // Référence relue au moment de décider (jamais celle du contexte envoyé au modèle) ; erreur : aucune
            ...(restoring ? { baseline: await this.repository.readBaseline(target).catch(() => null) } : {}),
          });
          return this.finish(incident, started, 'done', result.proposal, 'ok', usage, context.context_gaps, tools.calls, decision);
        }
        lastReason = `invalid_${result.reason}`;
        this.attemptFailed(incident, attempt, lastReason, tools.calls.length);
      } catch (error) {
        lastReason = deadline.aborted ? 'timeout' : error instanceof Error ? error.message.slice(0, 120) : 'error';
        this.attemptFailed(incident, attempt, lastReason, tools.calls.length);
        if (deadline.aborted) break;
      }
    }
    const status: DiagnosisStatus = lastReason.startsWith('invalid_') ? 'invalid_output' : 'unavailable';
    return this.finish(incident, started, status, null, lastReason, usage, context.context_gaps, tools.calls);
  }

  /**
   * Contexte construit champ par champ, à partir de valeurs choisies (ADR 0019) : composants de l'alerte et leurs
   * dépendances directes, configuration en direct, et pour les services de l'alerte, révisions, métriques,
   * journaux système et erreurs masquées sur la fenêtre d'observation.
   */
  async buildContext(
    incident: IncidentRecord,
    signal: AbortSignal,
    reader = new ComponentReader(this.collectors, incident.project ?? '', this.options.appRegion, new FactStore()),
  ): Promise<DiagnosisContext> {
    const until = this.now();
    const since = new Date(Math.min(incident.openedAt.getTime(), until.getTime()) - this.options.lookbackMinutes * 60_000);
    const gaps: string[] = [];
    const resolved = resolveComponents(this.options.components, this.options.env, {
      policyName: incident.policyName,
      conditionName: incident.conditionName,
      labels: incident.resourceLabels,
    });

    const settle = async <T>(c: ResolvedComponent, source: string, run: () => Promise<T>): Promise<T | undefined> => {
      try {
        return await run();
      } catch {
        gaps.push(`${c.id}:${source}`);
        return undefined;
      }
    };

    const [components, history] = await Promise.all([
      Promise.all(
        resolved.map(async (c): Promise<ComponentContext> => {
          const base = { id: c.id, kind: c.kind, name: c.name, role: c.role };
          if (c.kind !== 'cloud_run_service') {
            return { ...base, config: (await settle(c, 'config', () => reader.config(c, signal))) ?? null };
          }
          const reference = () => settle(c, 'reference_config', () => this.referenceConfig(c.name));
          if (c.role === 'dependency') {
            const [config, revisions, referenceConfig] = await Promise.all([
              settle(c, 'config', () => reader.config(c, signal)),
              settle(c, 'revisions', () => reader.revisions(c, signal)),
              reference(),
            ]);
            return { ...base, config: config ?? null, revisions: revisions ?? [], reference_config: referenceConfig ?? null };
          }
          const [config, revisions, counts, logs, errors, referenceConfig] = await Promise.all([
            settle(c, 'config', () => reader.config(c, signal)),
            settle(c, 'revisions', () => reader.revisions(c, signal)),
            settle(c, 'monitoring', () => reader.requestCounts(c, since, until, signal)),
            settle(c, 'logging', () => reader.logs(c, since, signal)),
            settle(c, 'application_logs', () => reader.applicationLogs(c, since, signal)),
            reference(),
          ]);
          return {
            ...base,
            config: config ?? null,
            reference_config: referenceConfig ?? null,
            revisions: revisions ?? [],
            request_counts: counts ?? [],
            request_logs: logs?.requests ?? [],
            system_logs: logs?.system ?? [],
            application_errors: errors ?? [],
          };
        }),
      ),
      this.repository.recentIncidents(incident.policyName, incident.id, 5).catch(() => {
        gaps.push('history');
        return [];
      }),
    ]);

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
        resource_labels: incident.resourceLabels,
        opened_at: incident.openedAt.toISOString(),
        reopen_count: incident.reopenCount,
      },
      window: {
        since: since.toISOString(),
        until: until.toISOString(),
        hours: Math.round(((until.getTime() - since.getTime()) / 3_600_000) * 10) / 10,
      },
      components,
      incident_history: history.map((h) => ({
        opened_at: h.openedAt.toISOString(),
        resolved_at: h.resolvedAt?.toISOString() ?? null,
        diagnosis_status: h.diagnosisStatus,
      })),
      available_runbooks: describeCatalogue(this.options.targets),
      context_gaps: gaps,
    };
  }

  private async referenceConfig(service: string): Promise<ReferenceConfig | null> {
    const baseline = await this.repository.readBaseline(service);
    if (!baseline) return null;
    return {
      ingress: baseline.ingress,
      min_instances: baseline.minInstances,
      max_instances: baseline.maxInstances,
      captured_at: baseline.capturedAt.toISOString(),
      captured_by: baseline.by,
    };
  }

  /** Une tentative ratée reste visible même si la suivante réussit (ex. requête d'enquête refusée par Vertex AI). */
  private attemptFailed(incident: IncidentRecord, attempt: number, reason: string, toolCalls: number): void {
    this.logger.log('WARNING', 'diagnosis_attempt_failed', {
      incidentId: incident.id,
      attempt,
      reason,
      withTools: attempt === 1,
      toolCalls,
    });
  }

  private async finish(
    incident: IncidentRecord,
    started: Date,
    status: DiagnosisStatus,
    proposal: ModelProposal | null,
    reason: string,
    usage: ModelUsage = { promptTokens: 0, outputTokens: 0, totalTokens: 0 },
    contextGaps: string[] = [],
    toolCalls: ToolCallRecord[] = [],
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
      toolCalls,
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
      toolCalls: toolCalls.map((c) => `${c.tool}(${Object.values(c.args).join(',')}):${c.outcome}`),
      contextGaps,
      tokens: usage.totalTokens,
    });
    await this.options.notifier?.notify({
      text: diagnosisMessage(incident, record),
      approvalToken: decision.approval?.token,
    });
    return status;
  }
}

function addUsage(total: ModelUsage, add: ModelUsage): void {
  total.promptTokens += add.promptTokens;
  total.outputTokens += add.outputTokens;
  total.totalTokens += add.totalTokens;
}
