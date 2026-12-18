import { HttpStatus, type Logger } from '@nestjs/common';
import { ApiException } from '../../core/errors/api-exceptions.js';
import {
  type GeoPoint,
  type Geocoder,
  GeocodingUnavailableError,
  type PostalAddress,
} from './geocoder.js';

export const addressNotFound = () =>
  new ApiException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Adresse introuvable : vérifier le numéro, la rue, le code postal et la ville, ou choisir une adresse proposée',
    'address_not_found',
  );

/**
 * Vérifie qu'une adresse existe avant de l'enregistrer (ADR 0017) : introuvable, 422 `address_not_found` et rien
 * n'est écrit ; service injoignable, l'adresse est acceptée sans position (null), à localiser plus tard, pour ne
 * jamais bloquer une inscription. Hors de France : non vérifiée (null).
 */
export async function checkAddress(
  geocoder: Geocoder,
  address: PostalAddress,
  logger: Logger,
): Promise<GeoPoint | null> {
  if (address.countryCode !== 'FR') return null;
  let point: GeoPoint | null;
  try {
    point = await geocoder.geocode(address);
  } catch (error) {
    if (!(error instanceof GeocodingUnavailableError)) throw error;
    logger.warn(`Adresse acceptée sans vérification : ${error.message}`);
    return null;
  }
  if (!point) throw addressNotFound();
  return point;
}
