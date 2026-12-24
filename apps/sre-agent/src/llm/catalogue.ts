// Catalogue FERMÉ des réponses possibles du modèle (ADR 0021, encore proposé). Au lot 3, une action proposée
// n'est qu'enregistrée : aucune n'est exécutée. `feature_flag_disable` est exclu (reporté par l'ADR 0021).

export const RUNBOOK_IDS = [
  'cloud_run_diagnostic',
  'rollback_cloud_run',
  'scale_cloud_run',
  'cloud_sql_diagnostic',
  'cloud_sql_scale',
  'restore_cloud_run_config',
  'restart_cloud_run',
  'limit_cloud_run_instances',
  'run_cloud_run_job',
] as const;

export type RunbookId = (typeof RUNBOOK_IDS)[number];
export type ActionId = RunbookId | 'none' | 'escalate';

export const DIAGNOSES = [
  'deployment_regression',
  'traffic_overload',
  'dependency_failure',
  'database_saturation',
  'database_unavailable',
  'configuration_error',
  'permission_error',
  'worker_stopped',
  'migration_failed',
  'scheduled_job_failed',
  'external_provider_failure',
  'transient',
  'unknown',
] as const;

export const SEVERITIES = ['critical', 'high', 'medium', 'low'] as const;

/** Cibles autorisées par runbook, pour un environnement (noms des services et de l'instance de base). */
export interface TargetAllowlist {
  cloudRunServices: readonly string[];
  /** Services lus par le diagnostic, sans action permise (sauf ceux de `rollbackOnlyCloudRunServices`). */
  readOnlyCloudRunServices: readonly string[];
  /** Services permis pour le seul retour arrière : ni nombre d'instances, ni configuration (ADR 0020). */
  rollbackOnlyCloudRunServices: readonly string[];
  /** Services que l'agent peut redémarrer (même image, même configuration). */
  restartableCloudRunServices: readonly string[];
  /** Jobs que l'agent peut relancer, sans aucun paramètre. */
  runnableCloudRunJobs: readonly string[];
  cloudSqlInstances: readonly string[];
}

export const DEFAULT_TARGETS: TargetAllowlist = {
  cloudRunServices: ['my-api', 'my-web-app'],
  readOnlyCloudRunServices: ['my-api-worker'],
  rollbackOnlyCloudRunServices: [],
  restartableCloudRunServices: [],
  runnableCloudRunJobs: [],
  cloudSqlInstances: [],
};

/**
 * Le worker (1 instance par conception) peut être ramené à sa révision précédente en dev seulement
 * (décision du propriétaire du 2026-12-23, ADR 0020). Double permissions.yaml : les deux doivent l'autoriser.
 */
export function rollbackOnlyServices(env: string): readonly string[] {
  return env === 'dev' ? ['my-api-worker'] : [];
}

/** Worker redémarrable en dev seulement (décision du propriétaire du 2026-12-24, ADR 0021). */
export function restartableServices(env: string): readonly string[] {
  return env === 'dev' ? ['my-api-worker'] : [];
}

/** Job relançable en dev seulement (2026-12-24, ADR 0021). Jamais la migration : elle ne se rejoue pas seule. */
export function runnableJobs(env: string): readonly string[] {
  return env === 'dev' ? ['file-scanner-signatures'] : [];
}

/** Seul service relié à la base dont on peut baisser le plafond (le worker a une instance par conception). */
const DATABASE_CLIENTS: readonly string[] = ['my-api'];

export function allowedTargets(action: ActionId, targets: TargetAllowlist): readonly string[] {
  switch (action) {
    case 'cloud_run_diagnostic':
      return [...targets.cloudRunServices, ...targets.readOnlyCloudRunServices];
    case 'rollback_cloud_run':
      return [...targets.cloudRunServices, ...targets.rollbackOnlyCloudRunServices];
    case 'scale_cloud_run':
    case 'restore_cloud_run_config':
      return targets.cloudRunServices;
    case 'restart_cloud_run':
      return targets.restartableCloudRunServices;
    case 'limit_cloud_run_instances':
      return targets.cloudRunServices.filter((s) => DATABASE_CLIENTS.includes(s));
    case 'run_cloud_run_job':
      return targets.runnableCloudRunJobs;
    case 'cloud_sql_diagnostic':
    case 'cloud_sql_scale':
      return targets.cloudSqlInstances;
    case 'none':
    case 'escalate':
      return [];
  }
}

/** Description donnée au modèle : identifiant, rôle, cibles et paramètres permis. */
export function describeCatalogue(targets: TargetAllowlist): object[] {
  return [
    {
      id: 'cloud_run_diagnostic',
      purpose: 'Lecture : révisions, trafic, erreurs et journaux système d\u2019un service Cloud Run.',
      targets: allowedTargets('cloud_run_diagnostic', targets),
      parameters: {},
    },
    {
      id: 'rollback_cloud_run',
      purpose: 'Renvoyer 100 % du trafic vers une révision précédente saine (pas de redéploiement).',
      targets: allowedTargets('rollback_cloud_run', targets),
      parameters: { revision: 'nom exact d\u2019une révision listée dans le contexte' },
    },
    {
      id: 'scale_cloud_run',
      purpose: 'Relever le nombre minimal ou maximal d\u2019instances, dans des bornes fixes.',
      targets: allowedTargets('scale_cloud_run', targets),
      parameters: { min_instances: 'entier 0 à 5 (facultatif)', max_instances: 'entier 1 à 10 (facultatif)' },
    },
    {
      id: 'cloud_sql_diagnostic',
      purpose: 'Lecture : état, palier, opérations en cours de l\u2019instance (sans connexion à la base).',
      targets: allowedTargets('cloud_sql_diagnostic', targets),
      parameters: {},
    },
    {
      id: 'cloud_sql_scale',
      purpose: 'Changer le palier de l\u2019instance. Toujours soumis à approbation humaine.',
      targets: allowedTargets('cloud_sql_scale', targets),
      parameters: { tier: 'palier Cloud SQL, par exemple db-g1-small' },
    },
    {
      id: 'restore_cloud_run_config',
      purpose:
        'Remettre l\u2019accès public (ingress) et le nombre d\u2019instances d\u2019un service à sa dernière configuration validée ' +
        '(reference_config dans le contexte). Aucun paramètre : les valeurs sont celles de la référence enregistrée.',
      targets: allowedTargets('restore_cloud_run_config', targets),
      parameters: {},
    },
    {
      id: 'restart_cloud_run',
      purpose:
        'Redémarrer un service bloqué (même image, même configuration), quand rien n\u2019indique une régression de ' +
        'déploiement ni une erreur de configuration.',
      targets: allowedTargets('restart_cloud_run', targets),
      parameters: {},
    },
    {
      id: 'limit_cloud_run_instances',
      purpose:
        'Baisser le nombre maximal d\u2019instances d\u2019un service quand ses connexions saturent la base ' +
        '(5 connexions par instance). Réduit la capacité du service.',
      targets: allowedTargets('limit_cloud_run_instances', targets),
      parameters: { max_instances: 'entier, inférieur au maximum actuel' },
    },
    {
      id: 'run_cloud_run_job',
      purpose: 'Relancer un job planifié en échec ou en retard (mise à jour des signatures antivirus).',
      targets: allowedTargets('run_cloud_run_job', targets),
      parameters: {},
    },
    { id: 'none', purpose: 'Aucune action utile (incident passager ou déjà résolu).', targets: [], parameters: {} },
    { id: 'escalate', purpose: 'Prévenir un humain avec le diagnostic.', targets: [], parameters: {} },
  ];
}
