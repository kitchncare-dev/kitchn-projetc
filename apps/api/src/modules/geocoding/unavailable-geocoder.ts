import { Geocoder, GeocodingUnavailableError } from './geocoder.js';
import type { GeoPoint } from './geocoder.js';

/** Géocodage non configuré sur Cloud Run (clé absente) : chaque appel échoue proprement (503 pour une zone). */
export class UnavailableGeocoder extends Geocoder {
  geocode(): Promise<GeoPoint | null> {
    return Promise.reject(
      new GeocodingUnavailableError('GOOGLE_MAPS_API_KEY absente'),
    );
  }
}
