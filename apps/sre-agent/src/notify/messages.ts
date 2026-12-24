import type { DiagnosisRecord } from '../incidents/repository.js';
import type { IncidentRecord } from '../incidents/incident.js';

// Textes envoyés au propriétaire sur Telegram (par le pont, route /sre/notify). Texte brut, en français.
// Contenu : alerte, diagnostic du modèle, action proposée, décision du moteur de règles. Aucune donnée de personne :
// tout vient du contexte déjà masqué (ADR 0019) ou des énumérations fermées du catalogue.

const DIAGNOSIS_LABELS: Record<string, string> = {
  deployment_regression: 'régression après un déploiement',
  traffic_overload: 'surcharge de trafic',
  dependency_failure: "panne d'une dépendance",
  database_saturation: 'base saturée',
  database_unavailable: 'base indisponible',
  configuration_error: 'erreur de configuration',
  permission_error: 'erreur de droits',
  worker_stopped: 'worker arrêté',
  migration_failed: 'migration en échec',
  scheduled_job_failed: 'tâche planifiée en échec',
  external_provider_failure: "panne d'un fournisseur externe",
  transient: 'incident passager',
  unknown: 'cause inconnue',
};

const ACTION_LABELS: Record<string, string> = {
  none: 'aucune action',
  escalate: 'escalade vers un humain',
  cloud_run_diagnostic: 'diagnostic Cloud Run (lecture seule)',
  rollback_cloud_run: 'retour à une révision précédente',
  scale_cloud_run: 'changement du nombre d’instances',
  cloud_sql_diagnostic: 'diagnostic Cloud SQL (lecture seule)',
  cloud_sql_scale: 'changement de taille de la base',
  restore_cloud_run_config: 'retour à la dernière configuration validée',
  restart_cloud_run: 'redémarrage',
  limit_cloud_run_instances: 'baisse du nombre maximal d’instances',
  run_cloud_run_job: 'relance de la tâche planifiée',
};

/** Conséquences à connaître avant d'approuver. */
const ACTION_WARNINGS: Record<string, string> = {
  cloud_sql_scale:
    'À savoir : la base redémarre (coupure de quelques minutes) et coûte plus cher. Reporte ensuite le palier dans Terraform (db_tier), sinon le prochain apply la ramène en arrière.',
  limit_cloud_run_instances:
    'À savoir : le service encaisse moins de trafic, et le maximum ne remonte pas tout seul : à toi de le remettre après l’incident.',
  restart_cloud_run: 'À savoir : les tâches en cours sont interrompues, puis reprises par la nouvelle instance.',
};

const FIELD_LABELS: Record<string, string> = {
  ingress: 'accès',
  minInstances: 'instances minimum',
  maxInstances: 'instances maximum',
};

const INGRESS_LABELS: Record<string, string> = {
  INGRESS_TRAFFIC_ALL: 'public',
  INGRESS_TRAFFIC_INTERNAL_ONLY: 'interne seulement',
  INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER: 'interne et équilibreur de charge',
};

const show = (value: string | number) => (typeof value === 'string' ? (INGRESS_LABELS[value] ?? value) : String(value));

const OUTCOME_LABELS: Record<string, string> = {
  allowed: 'autorisée',
  needs_approval: 'en attente de ton approbation',
  refused: 'refusée',
  no_action: 'aucune action',
  escalate: 'escalade vers un humain',
};

const STATUS_LABELS: Record<string, string> = {
  invalid_output: 'réponse du modèle invalide',
  unavailable: 'modèle indisponible',
  skipped_disabled: 'diagnostic désactivé',
  skipped_pii: 'contexte refusé par la barrière de confidentialité',
  skipped_budget: 'plafond du jour atteint',
};

export function diagnosisMessage(incident: IncidentRecord, record: DiagnosisRecord, timeZone = 'Europe/Paris'): string {
  const lines = [`🔎 Agent SRE : ${incident.policyName ?? 'alerte'}`];
  if (incident.summary) lines.push(incident.summary.slice(0, 300));
  const { proposal, decision } = record;

  if (!proposal) {
    lines.push('', `Pas de diagnostic : ${STATUS_LABELS[record.status] ?? record.status} (${record.reason}).`);
    return lines.join('\n');
  }

  lines.push(
    '',
    `Diagnostic : ${DIAGNOSIS_LABELS[proposal.diagnosis] ?? proposal.diagnosis} (gravité ${proposal.severity}, confiance ${Math.round(proposal.confidence * 100)} %)`,
    proposal.reasoning_summary,
    '',
    `Action proposée : ${ACTION_LABELS[proposal.action] ?? proposal.action}${proposal.target ? ` sur ${proposal.target}` : ''}`,
  );
  const parameters = Object.entries(proposal.parameters ?? {});
  if (parameters.length > 0) lines.push(`Paramètres : ${parameters.map(([k, v]) => `${k} = ${String(v)}`).join(', ')}`);

  if (decision.restore) {
    const at = decision.restore.baselineCapturedAt.toLocaleString('fr-FR', { timeZone, dateStyle: 'short', timeStyle: 'short' });
    lines.push(`Changement : ${decision.restore.changes.map((c) => `${FIELD_LABELS[c.field] ?? c.field} ${show(c.from)} → ${show(c.to)}`).join(' ; ')}`);
    lines.push(`Référence du ${at} (${decision.restore.baselineBy === 'owner' ? 'validée par toi' : 'capture automatique'})`);
  }
  lines.push(`Décision : ${OUTCOME_LABELS[decision.outcome] ?? decision.outcome} (${decision.rule ?? 'règle'} : ${decision.reason})`);
  if (decision.simulated) {
    lines.push(`Sans le blocage : ${OUTCOME_LABELS[decision.simulated.outcome] ?? decision.simulated.outcome} (${decision.simulated.reason})`);
  }
  if (decision.approval) {
    const warning = ACTION_WARNINGS[proposal.action];
    if (warning) lines.push(warning);
    const until = decision.approval.expiresAt.toLocaleTimeString('fr-FR', { timeZone, hour: '2-digit', minute: '2-digit' });
    lines.push('', `Approuver avant ${until} ? Rien n'est exécuté sans ton accord.`);
  }

  const details = [`${record.toolCalls.length} lecture(s) d'enquête`, `${record.usage.totalTokens} jetons`];
  if (record.contextGaps.length > 0) details.push(`manques : ${record.contextGaps.slice(0, 5).join(', ')}`);
  lines.push('', details.join(' · '));
  return lines.join('\n');
}
