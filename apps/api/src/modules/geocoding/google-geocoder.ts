import { Geocoder, GeocodingUnavailableError } from './geocoder.js';
import type { GeoPoint, PostalAddress } from './geocoder.js';

const ENDPOINT = 'https://maps.googleapis.com/maps/api/geocode/json';
const TIMEOUT_MS = 5000;

/** Résultats trop vagues pour situer un lieu d'intervention (pays, région entière). */
const TOO_VAGUE = new Set(['country', 'administrative_area_level_1']);

interface GoogleGeocodeResponse {
  status: string;
  error_message?: string;
  results?: {
    types?: string[];
    geometry?: { location?: { lat?: number; lng?: number } };
  }[];
}

type Fetch = typeof fetch;

/**
 * Google Maps Geocoding API (ADR 0009). Clé lue dans GOOGLE_MAPS_API_KEY (secret posé par Terraform sur Cloud Run),
 * jamais journalisée. Recherche limitée au pays de l'adresse (components=country).
 */
export class GoogleGeocoder extends Geocoder {
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: Fetch = fetch,
  ) {
    super();
  }

  async geocode(address: PostalAddress): Promise<GeoPoint | null> {
    const url = new URL(ENDPOINT);
    url.searchParams.set(
      'address',
      [
        address.addressLine1,
        address.addressLine2,
        address.postalCode,
        address.city,
      ]
        .filter((part) => part && part.trim())
        .join(', '),
    );
    url.searchParams.set(
      'components',
      `country:${address.countryCode}|postal_code:${address.postalCode}`,
    );
    url.searchParams.set('language', 'fr');
    url.searchParams.set('key', this.apiKey);

    let body: GoogleGeocodeResponse;
    try {
      const response = await this.fetchImpl(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok)
        throw new GeocodingUnavailableError(`HTTP ${response.status}`);
      body = (await response.json()) as GoogleGeocodeResponse;
    } catch (error) {
      if (error instanceof GeocodingUnavailableError) throw error;
      throw new GeocodingUnavailableError(
        error instanceof Error ? error.name : 'erreur réseau',
      );
    }

    if (body.status === 'ZERO_RESULTS') return null;
    if (body.status !== 'OK') throw new GeocodingUnavailableError(body.status);
    const first = body.results?.[0];
    const location = first?.geometry?.location;
    if (
      !first ||
      typeof location?.lat !== 'number' ||
      typeof location.lng !== 'number' ||
      (first.types ?? []).some((type) => TOO_VAGUE.has(type))
    )
      return null;
    return { latitude: location.lat, longitude: location.lng };
  }
}
