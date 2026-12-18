import { Module } from '@nestjs/common';
import { AddressesController } from './addresses.controller.js';
import { BanGeocoder } from './ban-geocoder.js';
import { Geocoder } from './geocoder.js';
import { resolveGeocoder } from './geocoding-config.js';
import { MemoryGeocoder } from './memory-geocoder.js';

/** Géocodage et suggestions d'adresses (ADR 0009, ADR 0017) : établissements, organisations, zones des techniciens. */
@Module({
  controllers: [AddressesController],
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
