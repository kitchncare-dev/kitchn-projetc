import { Logger } from '@nestjs/common';

export type GeocoderChoice =
  | { kind: 'google'; apiKey: string }
  | { kind: 'unavailable' }
  | { kind: 'memory' };

/**
 * Choix du géocodeur (ADR 0009) : Google si GOOGLE_MAPS_API_KEY est posée (secret, Terraform) ; sur Cloud Run
 * (ENV = dev ou prod) sans clé, géocodage indisponible (l'API démarre quand même : seules les zones des
 * techniciens sont refusées, 503) ; en local, en test et en CI, table en mémoire.
 */
export function resolveGeocoder(
  env: NodeJS.ProcessEnv = process.env,
): GeocoderChoice {
  const apiKey = env.GOOGLE_MAPS_API_KEY?.trim();
  if (apiKey) return { kind: 'google', apiKey };
  const logger = new Logger('GeocodingConfig');
  if (env.ENV === 'dev' || env.ENV === 'prod') {
    logger.error(
      'GOOGLE_MAPS_API_KEY absente : géocodage indisponible (secret à créer par Terraform, ADR 0009).',
    );
    return { kind: 'unavailable' };
  }
  logger.warn(
    'GOOGLE_MAPS_API_KEY absente : géocodage en mémoire (local, test ou CI uniquement).',
  );
  return { kind: 'memory' };
}
