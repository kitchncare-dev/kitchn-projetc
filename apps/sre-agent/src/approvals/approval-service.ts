import type { BaselineService, CaptureReport } from '../baselines/baseline-service.js';
import type { ActionRepository, MaintenanceRepository } from '../incidents/repository.js';
import type { Logger } from '../observability/logger.js';
import type { BreakerState } from '../policy/engine.js';
import type { AutonomyLevel } from '../policy/policy.js';
import { verificationPatch, type VerificationThresholds } from '../verification/verifier.js';
import type { Executor } from './workflow-executor.js';

// Approbation d'une action L2 sur Telegram (ADR 0022) et commandes humaines de l'agent (lot 5).
// Le pont Telegram ne transmet que ce que le propriétaire a cliqué ou tapé ; l'agent vérifie l'identité du pont
// (src/server.ts) puis TOUT revérifie ici, au moment du clic : une approbation est à usage unique (passage
// atomique pending_approval → running), expire, ne vaut que pour une action, et ne contourne ni l'interrupteur,
// ni le disjoncteur, ni un changement de règles. Dans le doute : rien n'est exécuté.

export interface ApprovalDeps {
  repository: ActionRepository & MaintenanceRepository & {
    readKillSwitch(): Promise<{ enabled: boolean }>;
    readBreaker(): Promise<BreakerState>;
  };
  executor: Executor;
  logger: Logger;
  policyVersion: string;
  configLevel: AutonomyLevel;
  /** Verrou de la cible pendant et après l'exécution (thresholds.limits.action_lock_minutes). */
  actionLockMinutes: number;
  /** Attente maximale du workflow, sous le délai de la requête (Cloud Run : 120 s). */
  executionDeadlineMs: number;
  /** Capture de la configuration de référence (/valider). Absent : commande refusée. */
  baselines?: BaselineService;
  /** Vérification après action : un workflow réussi passe en `verifying` (src/verification). */
  verification: VerificationThresholds;
  now?: () => Date;
}

export interface ApprovalReply {
  status: 'executed' | 'failed' | 'running' | 'rejected' | 'expired' | 'blocked' | 'unknown' | 'already_handled';
  /** Texte pour le propriétaire (Telegram). */
  message: string;
}

export const CONTROL_COMMANDS = [
  'kill_switch_off',
  'kill_switch_on',
  'breaker_reset',
  'maintenance_on',
  'maintenance_off',
  'maintenance_status',
  'baseline_capture',
] as const;
export type ControlCommand = (typeof CONTROL_COMMANDS)[number];

export interface ControlReply {
  message: string;
  /** maintenance_status : état lu (null : illisible). */
  maintenance?: boolean | null;
}

export class ApprovalService {
  constructor(private readonly deps: ApprovalDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  async answer(token: string, approved: boolean): Promise<ApprovalReply> {
    const { repository, logger } = this.deps;
    const action = await repository.findActionByToken(token);
    if (!action) return { status: 'unknown', message: '⛔ Action inconnue : rien n’a été exécuté.' };
    const label = `${action.runbook} sur ${action.target}`;
    if (action.status !== 'pending_approval') {
      return { status: 'already_handled', message: `ℹ️ ${label} : déjà traitée (${action.status}). Rien de plus n'est fait.` };
    }
    const now = this.now();
    const log = (event: string, extra: Record<string, unknown> = {}) =>
      logger.log('INFO', event, { actionId: action.id, incidentId: action.incidentId, runbook: action.runbook, ...extra });

    if (action.lockedUntil.getTime() <= now.getTime()) {
      await repository.transitionAction(action.id, 'pending_approval', { status: 'expired', lockedUntil: now, result: 'approval_expired', at: now });
      log('action_expired');
      return { status: 'expired', message: `⌛ ${label} : approbation expirée, rien n'a été exécuté.` };
    }
    if (!approved) {
      const done = await repository.transitionAction(action.id, 'pending_approval', {
        status: 'rejected',
        lockedUntil: now,
        result: 'rejected_by_owner',
        at: now,
      });
      log('action_rejected');
      return done
        ? { status: 'rejected', message: `🚫 ${label} : refusée, rien n'a été exécuté.` }
        : { status: 'already_handled', message: `ℹ️ ${label} : déjà traitée.` };
    }

    // Revérifications au moment de l'approbation. Interrupteur et disjoncteur : l'action reste en attente
    // (le propriétaire peut les lever puis cliquer à nouveau avant l'échéance).
    if (this.deps.configLevel === 'L1') {
      return this.block(action.id, label, 'niveau L1 imposé par la configuration (AUTONOMY_LEVEL)');
    }
    if (action.policyVersion !== this.deps.policyVersion) {
      await repository.transitionAction(action.id, 'pending_approval', { status: 'expired', lockedUntil: now, result: 'policy_changed', at: now });
      log('action_expired', { reason: 'policy_changed' });
      return { status: 'expired', message: `⌛ ${label} : les règles ont changé depuis la proposition, rien n'a été exécuté.` };
    }
    const [killSwitch, breaker, maintenance] = await Promise.all([
      repository.readKillSwitch(),
      repository.readBreaker(),
      repository.readMaintenance(),
    ]);
    if (maintenance !== false) {
      return this.block(action.id, label, maintenance === null ? 'mode maintenance illisible' : 'mode maintenance actif (/start_all le lève)');
    }
    if (killSwitch.enabled) {
      return this.block(action.id, label, "interrupteur général activé (/sre_on pour l'autoriser, puis clique à nouveau)");
    }
    if (breaker.open) return this.block(action.id, label, 'disjoncteur ouvert (/sre_rearmer pour le réarmer)');
    if (!this.deps.executor.canExecute(action.runbook)) {
      await repository.transitionAction(action.id, 'pending_approval', { status: 'rejected', lockedUntil: now, result: 'no_workflow', at: now });
      return { status: 'rejected', message: `⛔ ${label} : aucun workflow d'exécution pour ce runbook.` };
    }

    // Usage unique : seul le premier passage pending_approval → running gagne
    const lockedUntil = new Date(now.getTime() + this.deps.actionLockMinutes * 60_000);
    const won = await repository.transitionAction(action.id, 'pending_approval', {
      status: 'running',
      humanConfirmed: true,
      lockedUntil,
      result: 'approved_by_owner',
      at: now,
    });
    if (!won) return { status: 'already_handled', message: `ℹ️ ${label} : déjà traitée.` };
    log('action_approved');

    let result;
    try {
      // Nom de l'exécution enregistré dès son lancement : le balayage de vérification la retrouve si l'agent
      // s'arrête avant la fin ou si le délai d'attente est dépassé
      result = await this.deps.executor.execute(action, this.deps.executionDeadlineMs, async (executionName) => {
        // Échec d'écriture : journalisé, jamais bloquant (sans nom, le balayage tranchera à l'expiration du verrou)
        await repository
          .transitionAction(action.id, 'running', { status: 'running', executionName, at: this.now() })
          .catch((error: unknown) =>
            log('execution_name_not_saved', { error: error instanceof Error ? error.message.slice(0, 200) : 'unknown' }),
          );
      });
    } catch (error) {
      result = { state: 'failed' as const, detail: error instanceof Error ? error.message.slice(0, 200) : 'error' };
    }
    if (result.state === 'running') {
      log('action_still_running', { detail: result.detail });
      return {
        status: 'running',
        message: `⏳ ${label} : approuvée, workflow lancé, toujours en cours (${result.detail}). L'agent relira son issue et le vérifiera ; message à suivre.`,
      };
    }
    const finished = this.now();
    // Workflow réussi : rien n'est encore prouvé, la vérification décidera (succeeded ou verification_failed)
    const patch =
      result.state === 'succeeded'
        ? verificationPatch(finished, await repository.readIncident(action.incidentId).catch(() => null), this.deps.verification, result.detail)
        : { status: result.state, result: result.detail, at: finished };
    await repository.transitionAction(action.id, 'running', patch);
    logger.log(result.state === 'succeeded' ? 'INFO' : 'ERROR', 'action_executed', {
      actionId: action.id,
      incidentId: action.incidentId,
      runbook: action.runbook,
      target: action.target,
      state: result.state,
      detail: result.detail,
    });
    const v = this.deps.verification;
    return result.state === 'succeeded'
      ? {
          status: 'executed',
          message:
            `✅ ${label} : exécutée.\n${result.detail}\n` +
            `🔎 Vérification en cours : verdict d'ici ${v.deadline_minutes} min au plus (changement en place, incident ` +
            `résolu et stable ${v.stabilisation_minutes} min, erreurs 5xx sous ${Math.round(v.max_error_ratio * 100)} %).`,
        }
      : { status: 'failed', message: `❌ ${label} : échec du workflow.\n${result.detail}` };
  }

  async control(command: ControlCommand): Promise<ControlReply> {
    const now = this.now();
    const { repository } = this.deps;
    if (command !== 'maintenance_status') this.deps.logger.log('WARNING', 'control_command', { command });
    switch (command) {
      case 'kill_switch_off':
        await repository.setKillSwitch(false, 'désactivé depuis Telegram', now);
        return { message: "🟢 Interrupteur général désactivé : les actions approuvées peuvent s'exécuter. /sre_off pour tout bloquer." };
      case 'kill_switch_on':
        await repository.setKillSwitch(true, 'activé depuis Telegram', now);
        return { message: '🛑 Interrupteur général activé : plus aucune action ne sera exécutée.' };
      case 'breaker_reset':
        await repository.resetBreaker(now);
        return { message: '🔁 Disjoncteur réarmé : les échecs passés ne comptent plus.' };
      case 'maintenance_on':
        await repository.setMaintenance(true, 'telegram', now);
        return { message: '🔧 Mode maintenance : alertes enregistrées sans diagnostic, aucune action.', maintenance: true };
      case 'maintenance_off':
        await repository.setMaintenance(false, 'telegram', now);
        return { message: '🔧 Fin du mode maintenance : diagnostics et actions reprennent.', maintenance: false };
      case 'maintenance_status': {
        const maintenance = await repository.readMaintenance();
        return { message: maintenance === null ? 'Mode maintenance illisible' : `Mode maintenance : ${maintenance ? 'actif' : 'inactif'}`, maintenance };
      }
      case 'baseline_capture': {
        if (!this.deps.baselines) return { message: '⛔ Capture de la configuration de référence non configurée.' };
        return { message: captureMessage(await this.deps.baselines.captureByOwner(now)) };
      }
    }
  }

  private block(actionId: string, label: string, why: string): ApprovalReply {
    this.deps.logger.log('WARNING', 'action_blocked', { actionId, why });
    return { status: 'blocked', message: `⛔ ${label} : non exécutée, ${why}. Elle reste en attente jusqu'à son échéance.` };
  }
}

function captureMessage(report: CaptureReport): string {
  if (report.notAttempted) {
    return report.notAttempted === 'maintenance'
      ? "⛔ Configuration non enregistrée : mode maintenance actif. Lance /start_all d'abord."
      : '⛔ Configuration non enregistrée : mode maintenance illisible.';
  }
  const lines = ['📌 Configuration de référence'];
  for (const service of report.captured) {
    const saved = report.saved[service];
    lines.push(
      saved
        ? `✅ ${service} : ingress ${saved.ingress}, instances ${saved.minInstances} à ${saved.maxInstances}`
        : `✅ ${service} : reconfirmée`,
    );
  }
  for (const [service, reason] of Object.entries(report.skipped)) lines.push(`⚠️ ${service} : non enregistrée (${reason})`);
  return lines.join('\n');
}
