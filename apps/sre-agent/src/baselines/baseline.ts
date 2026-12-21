// Dernière configuration validée d'un service Cloud Run (« référence ») : ce que le runbook
// restore_cloud_run_config remet en place. Seuls ces trois champs sont restaurés ; leurs valeurs viennent de
// l'état observé du service à un moment validé, jamais du modèle :
//   - automatiquement, au battement (toutes les 6 h), si aucun incident n'est ouvert et hors maintenance ;
//   - à la demande du propriétaire (/valider sur Telegram).

export const INGRESS_VALUES = [
  'INGRESS_TRAFFIC_ALL',
  'INGRESS_TRAFFIC_INTERNAL_ONLY',
  'INGRESS_TRAFFIC_INTERNAL_LOAD_BALANCER',
] as const;

export type Ingress = (typeof INGRESS_VALUES)[number];

export interface ServiceSettings {
  ingress: Ingress;
  minInstances: number;
  maxInstances: number;
}

export interface CloudRunBaseline extends ServiceSettings {
  service: string;
  capturedAt: Date;
  /** auto : battement sans incident ; owner : /valider sur Telegram. */
  by: 'auto' | 'owner';
}

/** Réglages lisibles d'une configuration lue en direct ; null si un champ manque ou sort des valeurs connues. */
export function settingsOf(config: { ingress: string | null; minInstances: number | null; maxInstances: number | null }): ServiceSettings | null {
  const ingress = INGRESS_VALUES.find((v) => v === config.ingress);
  if (!ingress) return null;
  // Cloud Run omet minInstanceCount quand il vaut 0, et maxInstanceCount quand il vaut la valeur par défaut (100)
  const minInstances = config.minInstances ?? 0;
  const maxInstances = config.maxInstances ?? 100;
  if (!Number.isInteger(minInstances) || !Number.isInteger(maxInstances) || minInstances < 0 || maxInstances < 1) return null;
  return { ingress, minInstances, maxInstances };
}

/** Champs qui s'écartent de la référence (vide : déjà conforme). */
export function driftFromBaseline(current: ServiceSettings, baseline: ServiceSettings): (keyof ServiceSettings)[] {
  return (['ingress', 'minInstances', 'maxInstances'] as const).filter((k) => current[k] !== baseline[k]);
}

/** Paramètres transmis au workflow : la référence, telle qu'enregistrée. */
export function restoreParameters(baseline: ServiceSettings): Record<string, unknown> {
  return { ingress: baseline.ingress, min_instances: baseline.minInstances, max_instances: baseline.maxInstances };
}
