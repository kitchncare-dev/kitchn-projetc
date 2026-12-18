import { Geocoder } from './geocoder.js';
import type { AddressSuggestion, GeoPoint, PostalAddress } from './geocoder.js';

/** Quelques codes postaux connus, pour essayer l'application en local sans service externe. */
const DEFAULT_POINTS: Record<string, GeoPoint> = {
  '75001': { latitude: 48.8625, longitude: 2.3364 },
  '75011': { latitude: 48.8574, longitude: 2.3795 },
  '92100': { latitude: 48.8356, longitude: 2.241 },
  '69007': { latitude: 45.7458, longitude: 4.8417 },
  '13001': { latitude: 43.2999, longitude: 5.3841 },
  '33000': { latitude: 44.8378, longitude: -0.5792 },
};

/** Adresses proposées en local (suggestions), filtrées sur le texte saisi. */
const SAMPLE: AddressSuggestion[] = [
  ['10 Rue de Rivoli', '75001', 'Paris', 48.8606, 2.3376],
  ['12 Rue de la Roquette', '75011', 'Paris', 48.8551, 2.3735],
  ['4 Rue des Artisans', '69007', 'Lyon', 45.7458, 4.8417],
  ['1 Quai du Port', '13002', 'Marseille', 43.2965, 5.3698],
  ['8 Avenue de Paris', '94300', 'Vincennes', 48.8474, 2.4389],
  ['15 Cours de l’Intendance', '33000', 'Bordeaux', 44.8418, -0.5762],
].map(([line, postalCode, city, latitude, longitude]) => ({
  label: `${line} ${postalCode} ${city}`,
  addressLine1: line as string,
  postalCode: postalCode as string,
  city: city as string,
  latitude: latitude as number,
  longitude: longitude as number,
}));

/** Repère des tests : une adresse dont la rue contient ce mot est introuvable. */
export const UNKNOWN_ADDRESS_MARKER = 'introuvable';

const normalize = (value: string) =>
  value
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase();

/**
 * Géocodage en mémoire (local, test, CI), sans appel réseau. Toute adresse de métropole bien formée est trouvée :
 * position enregistrée par les tests (register) ou connue, sinon une position fixe propre au code postal, en mer
 * au large de la Bretagne pour ne tomber dans la zone d'aucun technicien de test. Introuvable : adresse hors de
 * France, code postal mal formé ou rue contenant « introuvable ».
 */
export class MemoryGeocoder extends Geocoder {
  private readonly points = new Map<string, GeoPoint>(
    Object.entries(DEFAULT_POINTS),
  );

  register(postalCode: string, point: GeoPoint): void {
    this.points.set(postalCode, point);
  }

  geocode(address: PostalAddress): Promise<GeoPoint | null> {
    const postalCode = address.postalCode.trim();
    if (
      address.countryCode !== 'FR' ||
      !/^\d{5}$/.test(postalCode) ||
      normalize(address.addressLine1).includes(UNKNOWN_ADDRESS_MARKER)
    )
      return Promise.resolve(null);
    const known = this.points.get(postalCode);
    if (known) return Promise.resolve(known);
    const n = Number(postalCode);
    return Promise.resolve({
      latitude: 47 + (n % 1000) / 10000,
      longitude: -8 - (n % 97) / 1000,
    });
  }

  suggest(query: string, limit = 5): Promise<AddressSuggestion[]> {
    const words = normalize(query).split(/\s+/).filter(Boolean);
    return Promise.resolve(
      SAMPLE.filter((s) =>
        words.every((word) => normalize(s.label).includes(word)),
      ).slice(0, limit),
    );
  }
}
