import { driftFromBaseline, settingsOf } from '../baselines/baseline.js';
import type { Executor, ExecutionResult } from '../approvals/workflow-executor.js';
import type { Collectors, CloudRunTarget } from '../diagnostics/collectors.js';
import type { IncidentRecord } from '../incidents/incident.js';
import type { ActionPatch, ActionRepository, BaselineRepository, MaintenanceRepository } from '../incidents/repository.js';
import type { Notifier } from '../notify/bridge-notifier.js';
import type { Logger } from '../observability/logger.js';
import type { ActionRecord } from '../policy/engine.js';
import type { Thresholds } from '../policy/policy.js';

// Vérification après action (ADR 0021, plan AIOps phase 6). Le verdict est calculé par ce code, jamais par le
// modèle, à partir de trois preuves lues en direct :
//   1. le changement demandé est en place sur la cible (trafic, nombre d'instances, configuration de référence) ;
//   2. l'incident à l'origine de l'action est résolu, sans réouverture, depuis la fenêtre de stabilisation ;
//   3. la part de réponses 5xx de la cible depuis l'action reste sous le seuil (sans trafic suffisant, cette
//      preuve est neutre : l'absence de trafic ne prouve rien, l'incident décide).
// Déroulé, à chaque top de vérification (Cloud Scheduler, toutes les 5 min, et au battement) :
//   - action `running` : l'exécution du workflow est relue (agent arrêté pendant l'attente, délai dépassé) ;
//   - action `verifying` : rien avant `settle_minutes` ; preuves complètes → `succeeded` ; changement absent ou
//     rechute → `verification_failed` aussitôt ; sinon on attend le top suivant, jusqu'à `deadline_minutes`, puis
//     `verification_failed` (raison : incident toujours ouvert, erreurs, ou données illisibles = inconclusive).
// Un échec ne déclenche AUCUNE autre action : le propriétaire est prévenu sur Telegram, le disjoncteur compte
// l'échec (statuts FAILED_STATUSES). En mode maintenance, la vérification est suspendue ; à l'échéance, l'action
// passe en `unverified` (comptée dans les limites, pas comme un échec). L'interrupteur général ne l'arrête pas :
// elle ne fait que lire.

export type VerificationThresholds = Thresholds['verification'];

const MINUTE = 60_000;

export interface Evidence {
  /** true : changement en place ; false : absent ; null : illisible. */
  changeInPlace: boolean | null;
  incident: IncidentRecord | null;
  /**
   * Autres incidents en cours sur la même alerte ou la même cible (Monitoring ouvre un NOUVEL incident quand une
   * condition refermée se redéclenche). null : illisible.
   */
  related: IncidentRecord[] | null;
  /** Requêtes de la cible depuis l'action (null : illisible). */
  requests: { total: number; errors: number } | null;
}

export type Verdict =
  | { outcome: 'proven' }
  | { outcome: 'wait' }
  | { outcome: 'failed'; reason: FailureReason };

export type FailureReason = 'change_not_in_place' | 'relapse' | 'still_firing' | 'errors_high' | 'not_stable' | 'inconclusive';

/** Début de la vérification : fin du workflow, verrou de la cible prolongé jusqu'à l'échéance. */
export function verificationPatch(
  finishedAt: Date,
  incident: IncidentRecord | null,
  thresholds: VerificationThresholds,
  result: string,
): ActionPatch {
  return {
    status: 'verifying',
    finishedAt,
    reopenCountAtFinish: incident ? incident.reopenCount : null,
    lockedUntil: new Date(finishedAt.getTime() + thresholds.deadline_minutes * MINUTE),
    result,
    at: finishedAt,
  };
}

/** Verdict pur, testé sans réseau. */
export function judge(action: ActionRecord, evidence: Evidence, now: Date, t: VerificationThresholds): Verdict {
  const finishedAt = action.finishedAt ?? action.createdAt;
  const deadline = finishedAt.getTime() + t.deadline_minutes * MINUTE;
  const { incident, requests, changeInPlace } = evidence;

  // Échecs certains : inutile d'attendre l'échéance
  if (changeInPlace === false) return { outcome: 'failed', reason: 'change_not_in_place' };
  const startReopens = action.reopenCountAtFinish;
  if (incident && startReopens !== null && startReopens !== undefined && incident.reopenCount > startReopens) {
    return { outcome: 'failed', reason: 'relapse' };
  }
  // Rechute sous un nouvel identifiant : un incident de la même alerte ou de la même cible ouvert après l'action
  if (evidence.related?.some((i) => i.openedAt.getTime() > finishedAt.getTime())) {
    return { outcome: 'failed', reason: 'relapse' };
  }
  // Job relancé : son exécution réussie est la preuve. L'alerte porte sur un journal ou un échec passé et ne se
  // referme que par auto_close (60 min) : l'attendre ferait échouer une relance réussie.
  if (action.runbook === 'run_cloud_run_job' && changeInPlace === true) return { outcome: 'proven' };
  // Un autre incident lié déjà en cours avant l'action : rien n'est prouvé tant qu'il dure
  const relatedFiring = evidence.related === null || evidence.related.length > 0;

  const resolved = incident?.state === 'RESOLVED';
  const stableSince = resolved
    ? Math.max(finishedAt.getTime(), incident.resolvedAt?.getTime() ?? finishedAt.getTime())
    : null;
  const stable = stableSince !== null && now.getTime() - stableSince >= t.stabilisation_minutes * MINUTE;
  const errorsOk =
    requests !== null && (requests.total < t.min_requests || requests.errors / requests.total <= t.max_error_ratio);

  if (changeInPlace === true && stable && errorsOk && !relatedFiring) return { outcome: 'proven' };
  if (now.getTime() < deadline) return { outcome: 'wait' };

  // Échéance atteinte sans preuve complète : la raison la plus parlante pour le propriétaire
  if ((incident && !resolved) || (evidence.related?.length ?? 0) > 0) return { outcome: 'failed', reason: 'still_firing' };
  if (requests !== null && !errorsOk) return { outcome: 'failed', reason: 'errors_high' };
  if (changeInPlace === null || requests === null || !incident || evidence.related === null) {
    return { outcome: 'failed', reason: 'inconclusive' };
  }
  return { outcome: 'failed', reason: 'not_stable' };
}

const REASON_LABELS: Record<FailureReason, string> = {
  change_not_in_place: "le changement demandé n'est pas en place sur la cible",
  relapse: "l'incident s'est rouvert après l'action (rechute)",
  still_firing: "l'incident est toujours ouvert",
  errors_high: 'la part de réponses 5xx reste au-dessus du seuil',
  not_stable: "l'incident ne s'est pas refermé assez longtemps avant l'échéance",
  inconclusive: 'preuves illisibles (métriques, configuration ou incident) : rien ne prouve le rétablissement',
};

export interface VerificationDeps {
  repository: Pick<ActionRepository, 'actionsByStatus' | 'transitionAction' | 'readIncident' | 'firingIncidents'> &
    Pick<MaintenanceRepository, 'readMaintenance'> &
    Pick<BaselineRepository, 'readBaseline'>;
  executor: Pick<Executor, 'status'>;
  collectors: Pick<Collectors, 'revisions' | 'cloudRunConfig' | 'requestCounts' | 'cloudSql' | 'cloudRunJob'>;
  logger: Logger;
  notifier?: Notifier;
  thresholds: VerificationThresholds;
  /** Projet et région de l'application (cibles Cloud Run). */
  project: string;
  region: string;
  /** Délai de lecture d'une action (collecteurs). */
  timeoutMs?: number;
  now?: () => Date;
}

export interface SweepReport {
  checked: number;
  succeeded: number;
  failed: number;
}

export class VerificationService {
  constructor(private readonly deps: VerificationDeps) {}

  private now(): Date {
    return this.deps.now?.() ?? new Date();
  }

  /** Un top : une lecture Firestore quand rien n'est à vérifier, aucune écriture. */
  async sweep(): Promise<SweepReport> {
    const report: SweepReport = { checked: 0, succeeded: 0, failed: 0 };
    const actions = await this.deps.repository.actionsByStatus(['running', 'verifying']);
    if (actions.length === 0) return report;
    const maintenance = await this.deps.repository.readMaintenance();
    for (const action of actions) {
      report.checked += 1;
      try {
        const outcome = action.status === 'running' ? await this.resume(action) : await this.verify(action, maintenance);
        if (outcome === 'succeeded') report.succeeded += 1;
        if (outcome === 'failed') report.failed += 1;
      } catch (error) {
        // Erreur de lecture : on retentera au top suivant (l'échéance finit par trancher)
        this.deps.logger.log('WARNING', 'verification_error', {
          actionId: action.id,
          error: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
        });
      }
    }
    return report;
  }

  /** Action restée `running` : relire l'exécution du workflow. */
  private async resume(action: ActionRecord): Promise<'failed' | 'started' | 'wait'> {
    const now = this.now();
    const label = `${action.runbook} sur ${action.target}`;
    if (!action.executionName) {
      // Pas d'exécution connue : tant que le verrou court, l'approbation est peut-être encore en train de la lancer
      if (action.lockedUntil.getTime() > now.getTime()) return 'wait';
      return (await this.fail(action, 'running', 'execution_unknown', `❓ ${label} : issue du workflow inconnue (exécution introuvable). Vérifie la cible dans la console ; aucune autre action automatique.`))
        ? 'failed'
        : 'wait';
    }
    let result: ExecutionResult;
    try {
      result = await this.deps.executor.status(action.executionName, this.signal());
    } catch (error) {
      // État illisible (exécution supprimée, droits) : on réessaie tant que le verrou court, puis on prévient
      if (action.lockedUntil.getTime() > now.getTime()) throw error;
      return (await this.fail(action, 'running', 'execution_unknown', `❓ ${label} : issue du workflow illisible. Vérifie la cible dans la console ; aucune autre action automatique.`))
        ? 'failed'
        : 'wait';
    }
    if (result.state === 'running') return 'wait';
    if (result.state === 'failed') {
      return (await this.fail(action, 'running', result.detail, `❌ ${label} : échec du workflow.\n${result.detail}`, 'failed'))
        ? 'failed'
        : 'wait';
    }
    const finishedAt = result.endedAt && result.endedAt.getTime() <= now.getTime() ? result.endedAt : now;
    const incident = await this.deps.repository.readIncident(action.incidentId);
    const won = await this.deps.repository.transitionAction(
      action.id,
      'running',
      verificationPatch(finishedAt, incident, this.deps.thresholds, result.detail),
    );
    if (won) this.deps.logger.log('INFO', 'verification_started', { actionId: action.id, resumed: true });
    return won ? 'started' : 'wait';
  }

  private async verify(action: ActionRecord, maintenance: boolean | null): Promise<'succeeded' | 'failed' | 'wait'> {
    const now = this.now();
    const t = this.deps.thresholds;
    const finishedAt = action.finishedAt ?? action.createdAt;
    const label = `${action.runbook} sur ${action.target}`;
    const deadline = finishedAt.getTime() + t.deadline_minutes * MINUTE;

    if (maintenance === true) {
      // Services éteints exprès : rien à prouver. À l'échéance, l'action reste comptée, sans être un échec.
      if (now.getTime() < deadline) return 'wait';
      const won = await this.deps.repository.transitionAction(action.id, 'verifying', {
        status: 'unverified',
        lockedUntil: now,
        result: 'maintenance',
        at: now,
      });
      if (won) {
        this.deps.logger.log('WARNING', 'verification_unverified', { actionId: action.id, reason: 'maintenance' });
        await this.notify(`🔧 ${label} : non vérifiée, mode maintenance pendant toute la vérification.`);
      }
      return 'wait';
    }
    if (now.getTime() < finishedAt.getTime() + t.settle_minutes * MINUTE) return 'wait';

    const evidence = await this.collect(action, finishedAt, now);
    const verdict = judge(action, evidence, now, t);
    this.deps.logger.log('INFO', 'verification_checked', {
      actionId: action.id,
      outcome: verdict.outcome,
      reason: verdict.outcome === 'failed' ? verdict.reason : null,
      changeInPlace: evidence.changeInPlace,
      incidentState: evidence.incident?.state ?? null,
      requests: evidence.requests?.total ?? null,
      errors: evidence.requests?.errors ?? null,
    });
    if (verdict.outcome === 'wait') return 'wait';
    if (verdict.outcome === 'proven') {
      const won = await this.deps.repository.transitionAction(action.id, 'verifying', {
        status: 'succeeded',
        lockedUntil: now,
        result: 'verified',
        at: now,
      });
      if (!won) return 'wait';
      this.deps.logger.log('INFO', 'verification_succeeded', { actionId: action.id, runbook: action.runbook, target: action.target });
      const minutes = Math.round((now.getTime() - finishedAt.getTime()) / MINUTE);
      await this.notify(
        action.runbook === 'run_cloud_run_job'
          ? `✅ ${label} : la tâche s'est terminée avec succès. L'alerte se refermera d'elle-même.`
          : `✅ ${label} : rétablissement vérifié (${minutes} min après l'action) : changement en place, incident résolu et stable, erreurs sous le seuil.`,
      );
      return 'succeeded';
    }
    const text =
      `⚠️ ${label} : vérification échouée, ${REASON_LABELS[verdict.reason]}.\n` +
      "Aucune autre action automatique sur cette cible : à toi de reprendre la main. L'échec compte pour le disjoncteur.";
    return (await this.fail(action, 'verifying', verdict.reason, text)) ? 'failed' : 'wait';
  }

  private async collect(action: ActionRecord, finishedAt: Date, now: Date): Promise<Evidence> {
    const target: CloudRunTarget = { project: this.deps.project, location: this.deps.region, service: action.target };
    const [changeInPlace, incident, firing, requests] = await Promise.all([
      this.changeInPlace(action, target).catch(() => null),
      this.deps.repository.readIncident(action.incidentId).catch(() => null),
      this.deps.repository.firingIncidents().catch(() => null),
      this.requests(target, new Date(finishedAt.getTime() + this.deps.thresholds.settle_minutes * MINUTE), now).catch(() => null),
    ]);
    const related =
      firing === null
        ? null
        : firing.filter(
            (i) =>
              i.id !== action.incidentId &&
              ((incident?.policyName != null && i.policyName === incident.policyName) ||
                Object.values(i.resourceLabels).includes(action.target)),
          );
    return { changeInPlace, incident, related, requests };
  }

  private async changeInPlace(action: ActionRecord, target: CloudRunTarget): Promise<boolean | null> {
    const p = action.parameters ?? {};
    switch (action.runbook) {
      case 'rollback_cloud_run': {
        const revisions = await this.deps.collectors.revisions(target, this.signal());
        if (revisions.length === 0 || typeof p.revision !== 'string') return null;
        return revisions.some((r) => r.name === p.revision && r.trafficPercent === 100);
      }
      case 'scale_cloud_run':
      case 'limit_cloud_run_instances': {
        const settings = settingsOf(await this.deps.collectors.cloudRunConfig(target, this.signal()));
        if (!settings) return null;
        if (typeof p.min_instances === 'number' && settings.minInstances !== p.min_instances) return false;
        if (typeof p.max_instances === 'number' && settings.maxInstances !== p.max_instances) return false;
        return true;
      }
      case 'restore_cloud_run_config': {
        const [config, baseline] = await Promise.all([
          this.deps.collectors.cloudRunConfig(target, this.signal()),
          this.deps.repository.readBaseline(action.target),
        ]);
        const settings = settingsOf(config);
        if (!settings || !baseline) return null;
        return driftFromBaseline(settings, baseline).length === 0;
      }
      case 'restart_cloud_run': {
        // Une révision créée depuis la proposition sert tout le trafic
        const serving = (await this.deps.collectors.revisions(target, this.signal())).find((r) => r.trafficPercent === 100);
        if (!serving?.createdAt) return null;
        return serving.ready === true && Date.parse(serving.createdAt) >= action.createdAt.getTime();
      }
      case 'run_cloud_run_job': {
        const { latestExecution: latest } = await this.deps.collectors.cloudRunJob(target.project, target.location, action.target, this.signal());
        if (!latest?.createdAt || latest.status === 'running' || latest.status === 'unknown') return null;
        return latest.status === 'succeeded' && Date.parse(latest.createdAt) >= action.createdAt.getTime();
      }
      case 'cloud_sql_scale': {
        const sql = await this.deps.collectors.cloudSql(target.project, action.target, this.signal());
        // Encore en redémarrage : on attend le top suivant
        if (!sql.tier || sql.state !== 'RUNNABLE') return null;
        return sql.tier === p.tier;
      }
      default:
        // Runbook sans workflow : jamais exécuté, donc jamais vérifié
        return null;
    }
  }

  private async requests(target: CloudRunTarget, since: Date, until: Date): Promise<{ total: number; errors: number } | null> {
    if (until.getTime() <= since.getTime()) return null;
    const series = await this.deps.collectors.requestCounts(target, since, until, this.signal());
    let total = 0;
    let errors = 0;
    let seen = 0;
    let kept = 0;
    for (const s of series) {
      // Un point couvre [fin - période, fin] : on écarte ceux qui commencent avant `since` (erreurs d'avant l'action)
      const points = s.points.filter((p) => {
        seen += 1;
        return Date.parse(p.end) - s.periodMinutes * MINUTE >= since.getTime();
      });
      kept += points.length;
      const count = points.reduce((sum, point) => sum + point.count, 0);
      total += count;
      if (s.responseClass === '5xx') errors += count;
    }
    // Des points, mais aucun entièrement après l'action : pas encore de mesure (on attend), pas « zéro trafic »
    if (seen > 0 && kept === 0) return null;
    return { total, errors };
  }

  /** Échec : une seule transition gagne, et seul le gagnant prévient le propriétaire. */
  private async fail(
    action: ActionRecord,
    from: 'running' | 'verifying',
    reason: string,
    text: string,
    status: 'failed' | 'verification_failed' = from === 'running' ? 'failed' : 'verification_failed',
  ): Promise<boolean> {
    const now = this.now();
    const won = await this.deps.repository.transitionAction(action.id, from, { status, lockedUntil: now, result: reason, at: now });
    if (!won) return false;
    this.deps.logger.log('ERROR', 'verification_failed', { actionId: action.id, runbook: action.runbook, target: action.target, reason, status });
    await this.notify(text);
    return true;
  }

  private async notify(text: string): Promise<void> {
    if (this.deps.notifier) await this.deps.notifier.notify({ text });
  }

  private signal(): AbortSignal {
    return AbortSignal.timeout(this.deps.timeoutMs ?? 15_000);
  }
}
