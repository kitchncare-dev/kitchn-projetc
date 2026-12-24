import type { CloudRunJobState, CloudSqlState, Revision } from '../diagnostics/collectors.js';
import { driftFromBaseline, type CloudRunBaseline, type ServiceSettings } from '../baselines/baseline.js';
import { allowedTargets, type RunbookId, type TargetAllowlist } from '../llm/catalogue.js';
import type { ModelProposal } from '../llm/schemas.js';
import { lowestLevel, type AutonomyLevel, type PolicyEnvironment, type PolicySet } from './policy.js';

// Moteur de règles (ADR 0021) : code pur, sans appel au modèle ni au réseau. Pour une proposition du modèle,
// il répond « refusé (règle, raison) », « approbation requise » ou « autorisé ». Les contrôles suivent l'ordre
// de l'ADR ; le premier refus l'emporte. Toute exception est convertie en refus par l'appelant (decider.ts).

export type Outcome = 'allowed' | 'needs_approval' | 'refused' | 'no_action' | 'escalate';

export type RuleId =
  | 'kill_switch'
  | 'circuit_breaker'
  | 'autonomy_level'
  | 'catalogue'
  | 'target'
  | 'parameters'
  | 'case'
  | 'confidence'
  | 'precondition'
  | 'cooldown'
  | 'rate_limit'
  | 'in_progress'
  | 'approval'
  | 'engine_error';

/**
 * Statuts d'une action réservée (collection actions). Après le workflow : `verifying` jusqu'au verdict de la
 * vérification (src/verification), puis `succeeded` (rétablissement prouvé), `verification_failed` (pas de preuve
 * à l'échéance) ou `unverified` (vérification impossible : mode maintenance ; compte dans les limites, pas comme un
 * échec).
 */
export type ActionStatus =
  | 'pending_approval'
  | 'reserved'
  | 'running'
  | 'verifying'
  | 'succeeded'
  | 'failed'
  | 'verification_failed'
  | 'unverified'
  | 'rejected'
  | 'expired';

/** Une action active garde le verrou de sa cible (jusqu'à `lockedUntil`) : pas d'autre action pendant la vérification. */
export const ACTIVE_STATUSES: readonly ActionStatus[] = ['pending_approval', 'reserved', 'running', 'verifying'];
export const FAILED_STATUSES: readonly ActionStatus[] = ['failed', 'verification_failed'];
/** Statuts qui n'ont rien changé : ils ne comptent ni dans les limites ni dans la carence. */
const NEUTRAL_STATUSES: readonly ActionStatus[] = ['rejected', 'expired'];

export interface ActionRecord {
  id: string;
  incidentId: string;
  runbook: RunbookId;
  target: string;
  status: ActionStatus;
  createdAt: Date;
  /** Fin du verrou de la cible : au-delà, une action jamais terminée ne bloque plus. */
  lockedUntil: Date;
  /** Un humain a approuvé ou confirmé cette action (L2). */
  humanConfirmed: boolean;
  /** Paramètres validés de la proposition (transmis tels quels au workflow du runbook, lot 5). */
  parameters?: Record<string, unknown>;
  /**
   * Jeton d'approbation (L2) : court et aléatoire, il relie le bouton Telegram à cette action seulement
   * (ADR 0022). Il ne donne aucun droit : seul le pont Telegram, authentifié, peut le présenter.
   */
  approvalToken?: string | null;
  /** Version des règles de la décision : une approbation est refusée si les règles ont changé depuis. */
  policyVersion?: string;
  /** Exécution Cloud Workflows, enregistrée dès son lancement (reprise par le balayage si l'agent s'arrête). */
  executionName?: string | null;
  /** Fin du workflow : point de départ de la vérification. */
  finishedAt?: Date | null;
  /** Réouvertures de l'incident à la fin du workflow : une réouverture de plus pendant la vérification est une rechute. */
  reopenCountAtFinish?: number | null;
}

export interface BreakerState {
  open: boolean;
  /** Dernier réarmement par un humain : les échecs antérieurs ne comptent plus. */
  resetAt: Date | null;
}

/** Faits lus par les collecteurs (jamais fournis par le modèle). */
export interface Facts {
  revisions: Revision[];
  cloudSql: CloudSqlState | null;
  /** run_cloud_run_job : dernière exécution du job visé. */
  job?: CloudRunJobState | null;
  /** Réglages lus en direct sur la cible ; pour restore_cloud_run_config, sa dernière configuration validée. */
  currentSettings?: ServiceSettings | null;
  baseline?: CloudRunBaseline | null;
}

export interface EngineInput {
  proposal: ModelProposal;
  incident: { id: string; openedAt: Date };
  env: PolicyEnvironment;
  /** Niveau de la configuration du service (variable AUTONOMY_LEVEL). */
  configLevel: AutonomyLevel;
  killSwitchEnabled: boolean;
  breaker: BreakerState;
  /** Actions des dernières 24 h au moins (toutes cibles). */
  history: ActionRecord[];
  facts: Facts;
  /** Cibles autorisées par la configuration du service : doublent permissions.yaml. */
  allowlist: TargetAllowlist;
  now: Date;
}

export interface Evaluation {
  outcome: Outcome;
  rule: RuleId | null;
  reason: string;
  effectiveLevel: AutonomyLevel | null;
  /** Le seuil du disjoncteur vient d'être atteint : l'appelant l'ouvre (réarmement humain). */
  tripBreaker: boolean;
}

export interface EvaluateOptions {
  /**
   * Simulation (niveau L1) : ignore l'interrupteur, le disjoncteur et le niveau d'autonomie, pour enregistrer
   * ce que les autres règles auraient décidé. Ne sert qu'à juger l'agent ; rien n'est réservé ni exécuté.
   */
  simulate?: boolean;
}

const MINUTE = 60_000;

export function evaluate(input: EngineInput, policies: PolicySet, options: EvaluateOptions = {}): Evaluation {
  const { proposal, now } = input;
  const refuse = (rule: RuleId, reason: string, effectiveLevel: AutonomyLevel | null = null, tripBreaker = false) =>
    ({ outcome: 'refused', rule, reason, effectiveLevel, tripBreaker }) as const;

  // Pas d'action : rien à contrôler. Prévenir un humain est toujours permis, même interrupteur activé.
  if (proposal.action === 'none') return result('no_action', null, 'model_proposed_none', null);
  if (proposal.action === 'escalate') return result('escalate', null, 'model_proposed_escalate', null);

  const runbookId = proposal.action;
  const target = proposal.target;
  const t = policies.thresholds;

  // 1. Interrupteur général et disjoncteur
  if (!options.simulate) {
    if (input.killSwitchEnabled) return refuse('kill_switch', 'kill_switch_enabled');
    if (input.breaker.open) return refuse('circuit_breaker', 'circuit_open');
    const since = Math.max(
      now.getTime() - t.circuit_breaker.window_minutes * MINUTE,
      input.breaker.resetAt?.getTime() ?? 0,
    );
    const failures = input.history.filter(
      (a) => FAILED_STATUSES.includes(a.status) && a.createdAt.getTime() >= since,
    ).length;
    if (failures >= t.circuit_breaker.max_failures) {
      return refuse('circuit_breaker', `failures_${failures}_in_window`, null, true);
    }
  }

  // 3. Catalogue (avant le niveau : le niveau dépend de la certification du runbook)
  const runbook = policies.runbooks[runbookId];
  const envPolicy = policies.environments[input.env];
  if (!runbook) return refuse('catalogue', 'runbook_not_in_catalogue');
  if (!envPolicy) return refuse('catalogue', 'environment_not_in_policies');

  // 2. Niveau d'autonomie effectif : le plus bas entre la configuration, l'environnement et le runbook
  const effectiveLevel = options.simulate
    ? 'L3'
    : lowestLevel(input.configLevel, envPolicy.autonomy_level, runbook.certified_level);
  if (effectiveLevel === 'L1') return refuse('autonomy_level', 'observation_only_L1', effectiveLevel);

  // 4. Cible : dans permissions.yaml ET dans la configuration du service
  const permitted = envPolicy.runbooks[runbookId] ?? [];
  if (!target || !permitted.includes(target) || !allowedTargets(runbookId, input.allowlist).includes(target)) {
    return refuse('target', 'target_not_permitted', effectiveLevel);
  }

  // 5. Paramètres dans les bornes (plus étroites que le schéma de sortie du modèle)
  const paramsError = checkParameters(proposal, policies);
  if (paramsError) return refuse('parameters', paramsError, effectiveLevel);

  // 6. Cas prévu pour ce runbook
  if (!runbook.diagnoses.includes(proposal.diagnosis)) return refuse('case', 'diagnosis_not_covered', effectiveLevel);
  if (!runbook.severities.includes(proposal.severity)) return refuse('case', 'severity_not_covered', effectiveLevel);

  // 7. Confiance : condition nécessaire, jamais suffisante
  if (proposal.confidence < runbook.min_confidence) {
    return refuse('confidence', `below_${runbook.min_confidence}`, effectiveLevel);
  }

  // 8. Préconditions, vérifiées sur les faits lus (jamais sur le modèle)
  const targetHistory = input.history
    .filter((a) => a.target === target)
    .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime());
  const precondition = checkPreconditions(input, policies, targetHistory);
  if (precondition.error) return refuse('precondition', precondition.error, effectiveLevel);

  // 9. Carence et limites de fréquence
  const counted = input.history.filter((a) => !NEUTRAL_STATUSES.includes(a.status));
  const countedOnTarget = targetHistory.filter((a) => !NEUTRAL_STATUSES.includes(a.status));
  const cooldown = t.limits.cooldown_minutes[runbookId] ?? 0;
  const last = countedOnTarget[0];
  if (last && cooldown > 0 && now.getTime() - last.createdAt.getTime() < cooldown * MINUTE) {
    return refuse('cooldown', `cooldown_${cooldown}_min`, effectiveLevel);
  }
  const lastHour = countedOnTarget.filter((a) => now.getTime() - a.createdAt.getTime() < 60 * MINUTE).length;
  if (lastHour >= t.limits.max_actions_per_target_per_hour) {
    return refuse('rate_limit', 'target_hourly_limit', effectiveLevel);
  }
  const lastDay = counted.filter((a) => now.getTime() - a.createdAt.getTime() < 24 * 60 * MINUTE).length;
  if (lastDay >= t.limits.max_actions_per_day) return refuse('rate_limit', 'daily_limit', effectiveLevel);

  // 10. Action déjà en cours pour cet incident ou cette cible
  const inProgress = input.history.some(
    (a) =>
      ACTIVE_STATUSES.includes(a.status) &&
      a.lockedUntil.getTime() > now.getTime() &&
      (a.incidentId === input.incident.id || a.target === target),
  );
  if (inProgress) return refuse('in_progress', 'action_in_progress', effectiveLevel);

  // 11. Approbation humaine : par le runbook, la cible, une précondition ou le niveau L2
  const approvalReasons = [
    runbook.requires_approval ? 'runbook' : null,
    runbook.approval_targets.includes(target) ? 'target' : null,
    precondition.approval,
    effectiveLevel === 'L2' ? 'level_L2' : null,
  ].filter((r): r is string => r !== null);
  if (approvalReasons.length > 0) {
    return result('needs_approval', 'approval', approvalReasons.join(','), effectiveLevel);
  }
  return result('allowed', null, 'all_rules_passed', effectiveLevel);
}

function result(outcome: Outcome, rule: RuleId | null, reason: string, effectiveLevel: AutonomyLevel | null): Evaluation {
  return { outcome, rule, reason, effectiveLevel, tripBreaker: false };
}

function checkParameters(proposal: ModelProposal, policies: PolicySet): string | null {
  const t = policies.thresholds;
  switch (proposal.action) {
    case 'scale_cloud_run': {
      const { min_instances: min, max_instances: max } = proposal.parameters;
      if (min !== undefined && min > t.scale_cloud_run.max_min_instances) return 'min_instances_above_limit';
      if (max !== undefined && max > t.scale_cloud_run.max_max_instances) return 'max_instances_above_limit';
      if (min !== undefined && max !== undefined && min > max) return 'min_above_max';
      return null;
    }
    case 'cloud_sql_scale':
      return t.cloud_sql_scale.tiers.includes(proposal.parameters.tier) ? null : 'tier_not_permitted';
    case 'limit_cloud_run_instances':
      return proposal.parameters.max_instances < t.limit_cloud_run_instances.lowest_max_instances
        ? 'max_instances_below_limit'
        : null;
    default:
      return null;
  }
}

function checkPreconditions(
  input: EngineInput,
  policies: PolicySet,
  targetHistory: ActionRecord[],
): { error: string | null; approval: string | null } {
  const { proposal, facts, incident } = input;
  const t = policies.thresholds;
  const ok = (approval: string | null = null) => ({ error: null, approval });
  const fail = (error: string) => ({ error, approval: null });

  switch (proposal.action) {
    case 'restore_cloud_run_config': {
      // Une référence doit exister, être assez récente, et la configuration actuelle s'en écarter
      if (!facts.baseline) return fail('no_baseline');
      if (!facts.currentSettings) return fail('current_config_unknown');
      const ageDays = (input.now.getTime() - facts.baseline.capturedAt.getTime()) / (24 * 60 * MINUTE);
      if (ageDays > t.restore_cloud_run_config.max_baseline_age_days) return fail('baseline_too_old');
      if (driftFromBaseline(facts.currentSettings, facts.baseline).length === 0) return fail('already_at_baseline');
      if (facts.baseline.minInstances > t.restore_cloud_run_config.max_min_instances) return fail('baseline_min_instances_above_limit');
      return ok();
    }
    case 'rollback_cloud_run': {
      const revisions = facts.revisions.filter((r) => r.createdAt !== null);
      if (revisions.length < 2) return fail('revisions_unknown');
      const current = [...revisions].sort((a, b) => b.trafficPercent - a.trafficPercent)[0];
      const wanted = revisions.find((r) => r.name === proposal.parameters.revision);
      if (!current || !wanted) return fail('revision_not_found');
      if (wanted.name === current.name) return fail('revision_is_current');
      if (wanted.ready !== true) return fail('revision_not_ready');
      const currentAt = Date.parse(current.createdAt ?? '');
      const wantedAt = Date.parse(wanted.createdAt ?? '');
      if (!(wantedAt < currentAt)) return fail('revision_not_older');
      // La hausse d'erreurs commence après la mise en service de la révision actuelle, dans la fenêtre
      const opened = incident.openedAt.getTime();
      if (currentAt > opened || opened - currentAt > t.rollback_cloud_run.regression_window_minutes * MINUTE) {
        return fail('incident_not_after_deployment');
      }
      // La révision visée a servi assez longtemps avant d'être remplacée
      const replacedAt = Math.min(
        ...revisions.map((r) => Date.parse(r.createdAt ?? '')).filter((at) => at > wantedAt),
      );
      if (replacedAt - wantedAt < t.rollback_cloud_run.min_healthy_minutes * MINUTE) {
        return fail('revision_not_proven_healthy');
      }
      // Jamais deux retours arrière de suite sur un même service sans humain
      const previous = targetHistory.find((a) => !NEUTRAL_STATUSES.includes(a.status));
      if (previous?.runbook === 'rollback_cloud_run' && !previous.humanConfirmed) return ok('consecutive_rollback');
      return ok();
    }
    case 'scale_cloud_run':
      // Le service doit être connu par une lecture récente : sans contexte, on refuse
      return facts.revisions.some((r) => r.ready === true) ? ok() : fail('service_state_unknown');
    case 'cloud_sql_scale': {
      const sql = facts.cloudSql;
      if (!sql?.tier) return fail('instance_state_unknown');
      if (sql.state !== 'RUNNABLE') return fail('instance_not_runnable');
      const tiers = t.cloud_sql_scale.tiers;
      const from = tiers.indexOf(sql.tier);
      const to = tiers.indexOf(proposal.parameters.tier);
      if (from < 0) return fail('current_tier_not_in_policy');
      if (to <= from) return fail('tier_not_an_upgrade');
      if (to - from > t.cloud_sql_scale.max_steps_up) return fail('tier_step_too_large');
      return ok();
    }
    case 'restart_cloud_run': {
      // Redémarrer ne répare ni une révision qui ne démarre pas, ni un service réglé à 0 instance. Et si le trafic est
      // épinglé sur une ancienne révision (après un retour arrière), la nouvelle ne prendrait pas le relais.
      const newest = facts.revisions
        .filter((r) => r.createdAt !== null)
        .sort((a, b) => Date.parse(b.createdAt ?? '') - Date.parse(a.createdAt ?? ''))[0];
      if (!newest) return fail('revisions_unknown');
      if (newest.ready !== true) return fail('latest_revision_not_ready');
      if (newest.trafficPercent !== 100) return fail('traffic_not_on_latest_revision');
      if (!facts.currentSettings) return fail('current_config_unknown');
      if (facts.currentSettings.minInstances < 1) return fail('min_instances_zero');
      return ok();
    }
    case 'limit_cloud_run_instances': {
      const settings = facts.currentSettings;
      if (!settings) return fail('current_config_unknown');
      const wanted = proposal.parameters.max_instances;
      if (wanted >= settings.maxInstances) return fail('not_a_reduction');
      if (wanted < settings.minInstances) return fail('below_min_instances');
      return ok();
    }
    case 'run_cloud_run_job': {
      if (!facts.job) return fail('job_state_unknown');
      const latest = facts.job.latestExecution;
      if (latest && latest.status !== 'succeeded' && latest.status !== 'failed') return fail('job_already_running');
      return ok();
    }
    default:
      return ok();
  }
}
