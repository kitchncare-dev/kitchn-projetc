import { Geocoder } from './geocoder.js';
import type { GeoPoint, PostalAddress } from './geocoder.js';

/** Quelques codes postaux connus, pour essayer l'application en local sans service externe. */
const DEFAULT_POINTS: Record<string, GeoPoint> = {
  '75001': { latitude: 48.8625, longitude: 2.3364 },
  '75011': { latitude: 48.8574, longitude: 2.3795 },
  '92100': { latitude: 48.8356, longitude: 2.241 },
  '69007': { latitude: 45.7458, longitude: 4.8417 },
  '13001': { latitude: 43.2999, longitude: 5.3841 },
  '33000': { latitude: 44.8378, longitude: -0.5792 },
};

/**
 * Géocodage en mémoire (local, test, CI) : position par code postal, sans appel réseau.
 * Les tests enregistrent les adresses dont ils ont besoin (register) ; une adresse inconnue est introuvable.
 */
export class MemoryGeocoder extends Geocoder {
  private readonly points = new Map<string, GeoPoint>(
    Object.entries(DEFAULT_POINTS),
  );

  register(postalCode: string, point: GeoPoint): void {
    this.points.set(postalCode, point);
  }

  geocode(address: PostalAddress): Promise<GeoPoint | null> {
    if (address.countryCode !== 'FR') return Promise.resolve(null);
    return Promise.resolve(this.points.get(address.postalCode.trim()) ?? null);
  }
}
