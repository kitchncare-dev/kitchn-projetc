import type { CloudRunBaseline } from '../baselines/baseline.js';
import type { ToolCallRecord } from '../diagnostics/investigation.js';
import type { NormalizedAlert } from '../ingestion/event-parser.js';
import type { ModelProposal } from '../llm/schemas.js';
import type { ModelUsage } from '../llm/vertex-gemini.js';
import type { Decision, DecisionRepository } from '../policy/decider.js';
import { ACTIVE_STATUSES, type ActionRecord, type BreakerState } from '../policy/engine.js';
import { applyAlert, incidentId, type DiagnosisStatus, type IncidentRecord, type Transition } from './incident.js';

// Registre des incidents. Chaque message Pub/Sub n'est appliqué qu'une fois : son identifiant est enregistré
// dans la même transaction que l'incident (Pub/Sub peut livrer un message plusieurs fois).

export type RecordResult =
  | { duplicate: true }
  | { duplicate: false; incidentId: string; transition: Transition; record: IncidentRecord };

export interface KillSwitch {
  enabled: boolean;
  reason: string | null;
}

/** Diagnostic enregistré (collection diagnostics), avec la décision du moteur de règles (lot 4). */
export interface DiagnosisRecord {
  incidentId: string;
  model: string | null;
  status: DiagnosisStatus;
  reason: string;
  proposal: ModelProposal | null;
  decision: Decision;
  usage: ModelUsage;
  contextGaps: string[];
  /** Outils d'enquête appelés par le modèle (lot 3 bis), dans l'ordre. */
  toolCalls: ToolCallRecord[];
  durationMs: number;
  createdAt: Date;
}

export function diagnosisId(record: Pick<DiagnosisRecord, 'incidentId' | 'createdAt'>): string {
  return `${record.incidentId}-${record.createdAt.getTime()}`;
}

/** Changement d'état d'une action (lot 5). Le verrou de la cible suit `lockedUntil`. */
export interface ActionPatch {
  status: ActionRecord['status'];
  humanConfirmed?: boolean;
  lockedUntil?: Date;
  /** Compte rendu court (raison du refus, résultat du workflow), sans donnée de personne. */
  result?: string;
  executionName?: string;
  finishedAt?: Date;
  reopenCountAtFinish?: number | null;
  at: Date;
}

/** Actions et commandes humaines (approbation sur Telegram, interrupteur, disjoncteur), lot 5. */
export interface ActionRepository {
  findActionByToken(token: string): Promise<ActionRecord | null>;
  /** Passe l'action de `from` à `patch.status`, dans une transaction. false : elle n'était plus dans l'état `from`. */
  transitionAction(id: string, from: ActionRecord['status'], patch: ActionPatch): Promise<boolean>;
  /** Actions dans l'un de ces statuts (vérification après action : `running`, `verifying`). */
  actionsByStatus(statuses: readonly ActionRecord['status'][]): Promise<ActionRecord[]>;
  /** Incident enregistré, ou null s'il est inconnu. */
  readIncident(id: string): Promise<IncidentRecord | null>;
  /** Incidents en cours (état FIRING), au plus 50 : rechute ouverte sous un nouvel identifiant par Monitoring. */
  firingIncidents(): Promise<IncidentRecord[]>;
  setKillSwitch(enabled: boolean, reason: string, at: Date): Promise<void>;
  resetBreaker(at: Date): Promise<void>;
}

/**
 * Mode maintenance (control/maintenance) : posé par /shutdown, levé par /start_all. Pendant la maintenance,
 * les alertes sont enregistrées sans diagnostic et aucune action ne s'exécute.
 * null : lecture impossible (l'appelant décide prudemment : pas d'exécution, mais l'alerte est diagnostiquée).
 */
export interface MaintenanceRepository {
  readMaintenance(): Promise<boolean | null>;
  setMaintenance(active: boolean, by: string, at: Date): Promise<void>;
}

/** Dernières configurations validées des services (collection baselines), pour restore_cloud_run_config. */
export interface BaselineRepository {
  readBaseline(service: string): Promise<CloudRunBaseline | null>;
  saveBaseline(baseline: CloudRunBaseline): Promise<void>;
  /** Vrai si un incident est en cours (état FIRING). Erreur : l'appelant ne crée pas de référence. */
  hasOpenIncident(): Promise<boolean>;
}

export interface IncidentRepository extends DecisionRepository, ActionRepository, MaintenanceRepository, BaselineRepository {
  recordAlert(alert: NormalizedAlert, messageId: string, now: Date): Promise<RecordResult>;
  recordHeartbeat(messageId: string, at: Date): Promise<{ duplicate: boolean }>;
  /** Interrupteur général (ADR 0020). Document absent ou illisible : considéré comme ACTIVÉ. */
  readKillSwitch(): Promise<KillSwitch>;
  /** Derniers incidents de la même règle d'alerte (hors l'incident courant), du plus récent au plus ancien. */
  recentIncidents(policyName: string | null, excludeId: string, limit: number): Promise<IncidentRecord[]>;
  /** Réserve un appel au modèle dans le plafond du jour (ADR 0019). false : plafond atteint, pas d'appel. */
  reserveModelCall(day: string, maxCalls: number, maxTokens: number): Promise<boolean>;
  addModelTokens(day: string, tokens: number): Promise<void>;
  /** Enregistre le diagnostic et son état sur l'incident. */
  recordDiagnosis(record: DiagnosisRecord): Promise<void>;
  /** Enregistre le contenu des règles chargées au démarrage (collection policies, une fois par version). */
  recordPolicyVersion(version: string, sources: Record<string, string>, at: Date): Promise<void>;
}

/** Registre en mémoire : tests et exécution locale. */
export class InMemoryIncidentRepository implements IncidentRepository {
  readonly incidents = new Map<string, IncidentRecord>();
  readonly processedMessages = new Set<string>();
  readonly heartbeats: Date[] = [];
  killSwitch: KillSwitch | null = { enabled: true, reason: 'Valeur initiale' };
  readonly diagnoses: DiagnosisRecord[] = [];
  readonly usage = new Map<string, { calls: number; tokens: number }>();
  breaker: BreakerState | null = { open: false, resetAt: null };
  readonly actions = new Map<string, ActionRecord>();
  readonly actionResults = new Map<string, string>();
  readonly policyVersions = new Map<string, Record<string, string>>();
  /** null : document illisible. */
  maintenance: boolean | null = false;
  readonly baselines = new Map<string, CloudRunBaseline>();

  readMaintenance(): Promise<boolean | null> {
    return Promise.resolve(this.maintenance);
  }

  setMaintenance(active: boolean): Promise<void> {
    this.maintenance = active;
    return Promise.resolve();
  }

  readBaseline(service: string): Promise<CloudRunBaseline | null> {
    return Promise.resolve(this.baselines.get(service) ?? null);
  }

  saveBaseline(baseline: CloudRunBaseline): Promise<void> {
    this.baselines.set(baseline.service, baseline);
    return Promise.resolve();
  }

  hasOpenIncident(): Promise<boolean> {
    return Promise.resolve([...this.incidents.values()].some((i) => i.state === 'FIRING'));
  }

  recordAlert(alert: NormalizedAlert, messageId: string, now: Date): Promise<RecordResult> {
    if (this.processedMessages.has(messageId)) return Promise.resolve({ duplicate: true });
    const id = incidentId(alert.project, alert.sourceIncidentId);
    const { record, transition } = applyAlert(this.incidents.get(id) ?? null, alert, now);
    this.incidents.set(id, record);
    this.processedMessages.add(messageId);
    return Promise.resolve({ duplicate: false, incidentId: id, transition, record });
  }

  recordHeartbeat(messageId: string, at: Date): Promise<{ duplicate: boolean }> {
    if (this.processedMessages.has(messageId)) return Promise.resolve({ duplicate: true });
    this.processedMessages.add(messageId);
    this.heartbeats.push(at);
    return Promise.resolve({ duplicate: false });
  }

  readKillSwitch(): Promise<KillSwitch> {
    return Promise.resolve(this.killSwitch ?? { enabled: true, reason: 'absent' });
  }

  recentIncidents(policyName: string | null, excludeId: string, limit: number): Promise<IncidentRecord[]> {
    const list = [...this.incidents.values()]
      .filter((i) => i.policyName === policyName && i.id !== excludeId)
      .sort((a, b) => b.openedAt.getTime() - a.openedAt.getTime())
      .slice(0, limit);
    return Promise.resolve(list);
  }

  reserveModelCall(day: string, maxCalls: number, maxTokens: number): Promise<boolean> {
    const current = this.usage.get(day) ?? { calls: 0, tokens: 0 };
    if (current.calls >= maxCalls || current.tokens >= maxTokens) return Promise.resolve(false);
    this.usage.set(day, { ...current, calls: current.calls + 1 });
    return Promise.resolve(true);
  }

  addModelTokens(day: string, tokens: number): Promise<void> {
    const current = this.usage.get(day) ?? { calls: 0, tokens: 0 };
    this.usage.set(day, { ...current, tokens: current.tokens + tokens });
    return Promise.resolve();
  }

  recordDiagnosis(record: DiagnosisRecord): Promise<void> {
    this.diagnoses.push(record);
    const incident = this.incidents.get(record.incidentId);
    if (incident) {
      this.incidents.set(incident.id, { ...incident, diagnosisStatus: record.status, diagnosisId: diagnosisId(record) });
    }
    return Promise.resolve();
  }

  readBreaker(): Promise<BreakerState> {
    return Promise.resolve(this.breaker ?? { open: true, resetAt: null });
  }

  findActionByToken(token: string): Promise<ActionRecord | null> {
    return Promise.resolve([...this.actions.values()].find((a) => a.approvalToken === token) ?? null);
  }

  transitionAction(id: string, from: ActionRecord['status'], patch: ActionPatch): Promise<boolean> {
    const current = this.actions.get(id);
    if (!current || current.status !== from) return Promise.resolve(false);
    this.actions.set(id, {
      ...current,
      status: patch.status,
      humanConfirmed: patch.humanConfirmed ?? current.humanConfirmed,
      lockedUntil: patch.lockedUntil ?? current.lockedUntil,
      executionName: patch.executionName ?? current.executionName,
      finishedAt: patch.finishedAt ?? current.finishedAt,
      reopenCountAtFinish: patch.reopenCountAtFinish === undefined ? current.reopenCountAtFinish : patch.reopenCountAtFinish,
    });
    this.actionResults.set(id, patch.result ?? '');
    return Promise.resolve(true);
  }

  actionsByStatus(statuses: readonly ActionRecord['status'][]): Promise<ActionRecord[]> {
    return Promise.resolve([...this.actions.values()].filter((a) => statuses.includes(a.status)));
  }

  readIncident(id: string): Promise<IncidentRecord | null> {
    return Promise.resolve(this.incidents.get(id) ?? null);
  }

  firingIncidents(): Promise<IncidentRecord[]> {
    return Promise.resolve([...this.incidents.values()].filter((i) => i.state === 'FIRING'));
  }

  setKillSwitch(enabled: boolean, reason: string): Promise<void> {
    this.killSwitch = { enabled, reason };
    return Promise.resolve();
  }

  resetBreaker(at: Date): Promise<void> {
    this.breaker = { open: false, resetAt: at };
    return Promise.resolve();
  }

  openBreaker(): Promise<void> {
    this.breaker = { open: true, resetAt: this.breaker?.resetAt ?? null };
    return Promise.resolve();
  }

  recentActions(since: Date): Promise<ActionRecord[]> {
    return Promise.resolve([...this.actions.values()].filter((a) => a.createdAt.getTime() >= since.getTime()));
  }

  reserveAction(action: ActionRecord): Promise<boolean> {
    if (this.actions.has(action.id)) return Promise.resolve(false);
    const locked = [...this.actions.values()].some(
      (a) =>
        a.target === action.target &&
        ACTIVE_STATUSES.includes(a.status) &&
        a.lockedUntil.getTime() > action.createdAt.getTime(),
    );
    if (locked) return Promise.resolve(false);
    this.actions.set(action.id, action);
    return Promise.resolve(true);
  }

  recordPolicyVersion(version: string, sources: Record<string, string>): Promise<void> {
    if (!this.policyVersions.has(version)) this.policyVersions.set(version, sources);
    return Promise.resolve();
  }
}
