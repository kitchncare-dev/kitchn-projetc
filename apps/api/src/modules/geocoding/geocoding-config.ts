import { Logger } from '@nestjs/common';

export type GeocoderChoice = { kind: 'ban' } | { kind: 'memory' };

/**
 * Choix du géocodeur (ADR 0017) : API Adresse de l'État sur Cloud Run (ENV = dev ou prod), sans clé ; en local,
 * en test et en CI, table en mémoire, sauf GEOCODER=ban pour essayer le vrai service depuis un poste.
 */
export function resolveGeocoder(
  env: NodeJS.ProcessEnv = process.env,
): GeocoderChoice {
  if (env.ENV === 'dev' || env.ENV === 'prod' || env.GEOCODER === 'ban')
    return { kind: 'ban' };
  new Logger('GeocodingConfig').warn(
    'Géocodage en mémoire (local, test ou CI) : GEOCODER=ban pour interroger l’API Adresse.',
  );
  return { kind: 'memory' };
}
