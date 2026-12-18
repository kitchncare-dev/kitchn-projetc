import { Module } from '@nestjs/common';
import { BanGeocoder } from './ban-geocoder.js';
import { Geocoder } from './geocoder.js';
import { resolveGeocoder } from './geocoding-config.js';
import { MemoryGeocoder } from './memory-geocoder.js';

/** Géocodage et vérification des adresses (ADR 0009, ADR 0017) : établissements, organisations, zones des techniciens. */
@Module({
  providers: [
    {
      provide: Geocoder,
      useFactory: (): Geocoder =>
        resolveGeocoder().kind === 'ban'
          ? new BanGeocoder()
          : new MemoryGeocoder(),
    },
  ],
  exports: [Geocoder],
})
export class GeocodingModule {}
