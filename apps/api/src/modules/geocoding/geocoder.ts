/** Position géographique (WGS 84, SRID 4326). */
export interface GeoPoint {
  latitude: number;
  longitude: number;
}

/** Adresse postale à géocoder. */
export interface PostalAddress {
  addressLine1: string;
  addressLine2?: string | null;
  postalCode: string;
  city: string;
  countryCode: string;
}

/** Le service de géocodage ne répond pas, refuse la requête ou n'est pas configuré. */
export class GeocodingUnavailableError extends Error {
  constructor(reason: string) {
    super(`Géocodage indisponible : ${reason}`);
    this.name = 'GeocodingUnavailableError';
  }
}

/**
 * Géocodage d'une adresse (ADR 0009) : Google Maps Geocoding sur Cloud Run, table en mémoire en local et en test.
 * Renvoie null si l'adresse est introuvable ou trop imprécise ; lève GeocodingUnavailableError si le service
 * ne peut pas répondre.
 */
export abstract class Geocoder {
  abstract geocode(address: PostalAddress): Promise<GeoPoint | null>;
}
