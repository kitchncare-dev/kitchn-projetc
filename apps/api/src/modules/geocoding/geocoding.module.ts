import { Module } from '@nestjs/common';
import { Geocoder } from './geocoder.js';
import { resolveGeocoder } from './geocoding-config.js';
import { GoogleGeocoder } from './google-geocoder.js';
import { MemoryGeocoder } from './memory-geocoder.js';
import { UnavailableGeocoder } from './unavailable-geocoder.js';

/** Géocodage des adresses (ADR 0009) : techniciens (zone, F11) et établissements. */
@Module({
  providers: [
    {
      provide: Geocoder,
      useFactory: (): Geocoder => {
        const choice = resolveGeocoder();
        if (choice.kind === 'google') return new GoogleGeocoder(choice.apiKey);
        if (choice.kind === 'unavailable') return new UnavailableGeocoder();
        return new MemoryGeocoder();
      },
    },
  ],
  exports: [Geocoder],
})
export class GeocodingModule {}
