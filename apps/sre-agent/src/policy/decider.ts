import { randomBytes } from 'node:crypto';

import { driftFromBaseline, restoreParameters, type CloudRunBaseline, type ServiceSettings } from '../baselines/baseline.js';
import type { TargetAllowlist } from '../llm/catalogue.js';
import type { ModelProposal } from '../llm/schemas.js';
import type { Logger } from '../observability/logger.js';
import {
  evaluate,
  type ActionRecord,
  type BreakerState,
  type Evaluation,
  type Facts,
  type Outcome,
  type RuleId,
} from './engine.js';
import type { AutonomyLevel, PolicyEnvironment, PolicySet } from './policy.js';

// Décision sur une proposition du modèle (lot 4) : lit l'interrupteur, le disjoncteur et l'historique des
// actions, applique le moteur de règles, puis RÉSERVE l'action si elle est autorisée ou soumise à approbation.
// Rien n'est exécuté ici : une action « pending_approval » n'est exécutée qu'après l'approbation d'un humain sur
// Telegram (src/approvals, lot 5). Une erreur, quelle qu'elle soit = refus.

export interface Decision {
  outcome: Outcome;
  rule: RuleId | null;
  reason: string;
  effectiveLevel: AutonomyLevel | null;
  policyVersion: string;
  /** Au niveau L1 : ce que les autres règles auraient décidé (pour juger l'agent avant de passer en L2). */
  simulated: { outcome: Outcome; rule: RuleId | null; reason: string } | null;
  /** Action réservée (collection actions), si la décision en crée une. */
  actionId: string | null;
  /** Approbation attendue (niveau L2) : jeton du bouton Telegram et échéance. */
  approval?: { token: string; expiresAt: Date } | null;
  /** Restauration réservée : écarts « actuel → référence », montrés au propriétaire avant son approbation. */
  restore?: RestoreChange | null;
}

export interface RestoreChange {
  changes: { field: keyof ServiceSettings; from: string | number; to: string | number }[];
  baselineCapturedAt: Date;
  baselineBy: CloudRunBaseline['by'];
}

export interface DecisionRepository {
  /** Interrupteur général (ADR 0020). Absent ou illisible : ACTIVÉ. */
  readKillSwitch(): Promise<{ enabled: boolean }>;
  /** Disjoncteur. Illisible : OUVERT. */
  readBreaker(): Promise<BreakerState>;
  openBreaker(reason: string, at: Date): Promise<void>;
  /** Actions créées depuis `since` (toutes cibles). */
  recentActions(since: Date): Promise<ActionRecord[]>;
  /**
   * Réserve l'action et verrouille sa cible, dans une transaction. false : une action existe déjà pour cet
   * incident et ce runbook, ou la cible est verrouillée par une autre action non terminée.
   */
  reserveAction(action: ActionRecord): Promise<boolean>;
}

export interface DeciderOptions {
  env: PolicyEnvironment;
  configLevel: AutonomyLevel;
  allowlist: TargetAllowlist;
}

export class Decider {
  constructor(
    private readonly policies: PolicySet,
    private readonly repository: DecisionRepository,
    private readonly logger: Logger,
    private readonly options: DeciderOptions,
    private readonly now: () => Date = () => new Date(),
  ) {}

  get policyVersion(): string {
    return this.policies.version;
  }

  /** Décision pour une sortie du modèle absente ou invalide : aucune action. */
  noProposal(reason: string): Decision {
    return {
      outcome: 'no_action',
      rule: null,
      reason,
      effectiveLevel: null,
      policyVersion: this.policies.version,
      simulated: null,
      actionId: null,
    };
  }

  async decide(incident: { id: string; openedAt: Date }, proposal: ModelProposal, facts: Facts): Promise<Decision> {
    const now = this.now();
    try {
      const historyWindow = Math.max(24 * 60, this.policies.thresholds.circuit_breaker.window_minutes);
      const [killSwitch, breaker, history] = await Promise.all([
        this.repository.readKillSwitch(),
        this.repository.readBreaker(),
        this.repository.recentActions(new Date(now.getTime() - historyWindow * 60_000)),
      ]);
      const input = {
        proposal,
        incident,
        env: this.options.env,
        configLevel: this.options.configLevel,
        killSwitchEnabled: killSwitch.enabled,
        breaker,
        history,
        facts,
        allowlist: this.options.allowlist,
        now,
      };
      const real = evaluate(input, this.policies);
      if (real.tripBreaker) {
        await this.repository.openBreaker(real.reason, now);
        this.logger.log('ERROR', 'circuit_breaker_opened', { incidentId: incident.id, reason: real.reason });
      }
      // Au niveau L1 (ou interrupteur activé), on enregistre aussi ce que les règles auraient décidé
      const blockedUpstream = real.rule === 'autonomy_level' || real.rule === 'kill_switch';
      const simulated = blockedUpstream ? summary(evaluate(input, this.policies, { simulate: true })) : null;

      let actionId: string | null = null;
      let approval: Decision['approval'] = null;
      let restore: RestoreChange | null = null;
      let decided: Evaluation = real;
      if (real.outcome === 'allowed' || real.outcome === 'needs_approval') {
        const target = proposal.target ?? '';
        const action: ActionRecord = {
          id: `${incident.id}-${proposal.action}`,
          incidentId: incident.id,
          runbook: proposal.action as ActionRecord['runbook'],
          target,
          status: real.outcome === 'allowed' ? 'reserved' : 'pending_approval',
          createdAt: now,
          lockedUntil: new Date(
            now.getTime() +
              (real.outcome === 'allowed'
                ? this.policies.thresholds.limits.action_lock_minutes
                : this.policies.thresholds.approval.ttl_minutes) *
                60_000,
          ),
          humanConfirmed: false,
          // Restauration : les valeurs sont celles de la référence enregistrée, jamais celles du modèle
          parameters:
            proposal.action === 'restore_cloud_run_config' && facts.baseline
              ? restoreParameters(facts.baseline)
              : proposal.parameters,
          approvalToken: real.outcome === 'needs_approval' ? randomBytes(9).toString('base64url') : null,
          policyVersion: this.policies.version,
        };
        if (await this.repository.reserveAction(action)) {
          actionId = action.id;
          if (action.approvalToken) approval = { token: action.approvalToken, expiresAt: action.lockedUntil };
          if (proposal.action === 'restore_cloud_run_config' && facts.baseline && facts.currentSettings) {
            const { baseline, currentSettings } = facts;
            restore = {
              changes: driftFromBaseline(currentSettings, baseline).map((field) => ({
                field,
                from: currentSettings[field],
                to: baseline[field],
              })),
              baselineCapturedAt: baseline.capturedAt,
              baselineBy: baseline.by,
            };
          }
        } else {
          decided = { ...real, outcome: 'refused', rule: 'in_progress', reason: 'reservation_conflict' };
        }
      }
      return {
        ...summary(decided),
        effectiveLevel: decided.effectiveLevel,
        policyVersion: this.policies.version,
        simulated,
        actionId,
        approval,
        restore,
      };
    } catch (error) {
      this.logger.log('ERROR', 'decision_engine_error', {
        incidentId: incident.id,
        error: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
      });
      return {
        outcome: 'refused',
        rule: 'engine_error',
        reason: 'engine_error',
        effectiveLevel: null,
        policyVersion: this.policies.version,
        simulated: null,
        actionId: null,
      };
    }
  }
}

function summary(e: Evaluation): { outcome: Outcome; rule: RuleId | null; reason: string } {
  return { outcome: e.outcome, rule: e.rule, reason: e.reason };
}
