import { Geocoder, GeocodingUnavailableError } from './geocoder.js';
import type { AddressSuggestion, GeoPoint, PostalAddress } from './geocoder.js';

/** Service de géocodage de la Géoplateforme (IGN), qui sert la Base Adresse Nationale (ex-api-adresse.data.gouv.fr). */
export const BAN_SEARCH_URL = 'https://data.geopf.fr/geocodage/search';
const TIMEOUT_MS = 4000;

/** Seuil de confiance pour accepter une adresse saisie (0 à 1). */
export const MIN_SCORE = 0.5;

/** Précisions suffisantes pour situer un lieu d'intervention : numéro dans la rue, ou rue entière. */
const PRECISE = new Set(['housenumber', 'street']);

interface BanFeature {
  geometry?: { coordinates?: unknown };
  properties?: {
    label?: unknown;
    name?: unknown;
    postcode?: unknown;
    city?: unknown;
    type?: unknown;
    score?: unknown;
  };
}

type Fetch = typeof fetch;

const text = (value: unknown): string =>
  typeof value === 'string' ? value.trim() : '';

/** Lit une réponse GeoJSON ; ignore toute entrée incomplète ou trop vague (ville, lieu-dit). */
function parse(
  feature: BanFeature,
): (AddressSuggestion & { score: number }) | null {
  const p = feature.properties ?? {};
  const coordinates = feature.geometry?.coordinates;
  if (
    !Array.isArray(coordinates) ||
    typeof coordinates[0] !== 'number' ||
    typeof coordinates[1] !== 'number'
  )
    return null;
  const addressLine1 = text(p.name);
  const postalCode = text(p.postcode);
  const city = text(p.city);
  if (
    !PRECISE.has(text(p.type)) ||
    !addressLine1 ||
    !/^\d{5}$/.test(postalCode) ||
    !city
  )
    return null;
  return {
    label: text(p.label) || `${addressLine1} ${postalCode} ${city}`,
    addressLine1,
    postalCode,
    city,
    longitude: coordinates[0],
    latitude: coordinates[1],
    score: typeof p.score === 'number' ? p.score : 0,
  };
}

/**
 * API Adresse de l'État (ADR 0017), sans clé : suggestions pendant la saisie et vérification des adresses
 * enregistrées. Appelée seulement par l'API, jamais par le navigateur.
 */
export class BanGeocoder extends Geocoder {
  constructor(private readonly fetchImpl: Fetch = fetch) {
    super();
  }

  private async search(
    params: Record<string, string>,
  ): Promise<(AddressSuggestion & { score: number })[]> {
    const url = new URL(BAN_SEARCH_URL);
    url.searchParams.set('index', 'address');
    for (const [key, value] of Object.entries(params))
      url.searchParams.set(key, value);
    let body: { features?: unknown };
    try {
      const response = await this.fetchImpl(url, {
        signal: AbortSignal.timeout(TIMEOUT_MS),
        headers: { accept: 'application/json' },
      });
      if (!response.ok)
        throw new GeocodingUnavailableError(`HTTP ${response.status}`);
      body = (await response.json()) as { features?: unknown };
    } catch (error) {
      if (error instanceof GeocodingUnavailableError) throw error;
      throw new GeocodingUnavailableError(
        error instanceof Error ? error.name : 'erreur réseau',
      );
    }
    if (!Array.isArray(body.features))
      throw new GeocodingUnavailableError('réponse inattendue');
    return (body.features as BanFeature[])
      .map(parse)
      .filter((s): s is AddressSuggestion & { score: number } => s !== null);
  }

  async geocode(address: PostalAddress): Promise<GeoPoint | null> {
    if (address.countryCode !== 'FR') return null;
    const postalCode = address.postalCode.trim();
    const results = await this.search({
      q: `${address.addressLine1} ${postalCode} ${address.city}`.trim(),
      postcode: postalCode,
      limit: '1',
    });
    const best = results[0];
    if (!best || best.postalCode !== postalCode || best.score < MIN_SCORE)
      return null;
    return { latitude: best.latitude, longitude: best.longitude };
  }

  async suggest(query: string, limit = 5): Promise<AddressSuggestion[]> {
    const results = await this.search({
      q: query.trim(),
      autocomplete: '1',
      limit: String(limit),
    });
    return results.map(({ score: _score, ...suggestion }) => suggestion);
  }
}
