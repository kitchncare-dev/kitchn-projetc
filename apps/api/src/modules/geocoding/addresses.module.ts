import { Module } from '@nestjs/common';
import { AddressesController } from './addresses.controller.js';
import { GeocodingModule } from './geocoding.module.js';

/**
 * Suggestions d'adresses (ADR 0017) : route HTTP seulement. Séparée de GeocodingModule, que le worker importe
 * aussi (via les modules métier) sans le limiteur de requêtes de l'application HTTP.
 */
@Module({
  imports: [GeocodingModule],
  controllers: [AddressesController],
})
export class AddressesModule {}
