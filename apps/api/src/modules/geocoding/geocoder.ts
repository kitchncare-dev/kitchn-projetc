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

/** Adresse proposée pendant la saisie (ADR 0017) : déjà localisée, à recopier telle quelle dans le formulaire. */
export interface AddressSuggestion {
  /** Libellé complet, ex. « 10 Rue de Rivoli 75004 Paris » */
  label: string;
  addressLine1: string;
  postalCode: string;
  city: string;
  latitude: number;
  longitude: number;
}

/** Le service de géocodage ne répond pas, refuse la requête ou n'est pas configuré. */
export class GeocodingUnavailableError extends Error {
  constructor(reason: string) {
    super(`Géocodage indisponible : ${reason}`);
    this.name = 'GeocodingUnavailableError';
  }
}

/**
 * Géocodage et suggestions d'adresses (ADR 0009, fournisseur précisé par l'ADR 0017) : API Adresse de l'État sur
 * Cloud Run, table en mémoire en local et en test. Lève GeocodingUnavailableError si le service ne peut pas répondre.
 */
export abstract class Geocoder {
  /** Position d'une adresse ; null si elle est introuvable ou trop imprécise (rue ou numéro exigés). */
  abstract geocode(address: PostalAddress): Promise<GeoPoint | null>;

  /** Adresses de France qui commencent par le texte saisi (5 au plus). */
  abstract suggest(query: string, limit?: number): Promise<AddressSuggestion[]>;
}
