import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { FilesModule } from '../files/files.module.js';
import { GeocodingModule } from '../geocoding/geocoding.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import {
  OrganizationSparePartsController,
  SparePartsController,
} from './spare-parts.controller.js';
import { SparePartsService } from './spare-parts.service.js';

/** Pièces détachées proposées par les services techniques de CHR (F31). */
@Module({
  imports: [AuditModule, FilesModule, GeocodingModule, OrganizationsModule],
  controllers: [OrganizationSparePartsController, SparePartsController],
  providers: [SparePartsService],
})
export class SparePartsModule {}
