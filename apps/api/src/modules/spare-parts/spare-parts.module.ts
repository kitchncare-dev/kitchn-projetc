import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { FilesModule } from '../files/files.module.js';
import { GeocodingModule } from '../geocoding/geocoding.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import {
  OrganizationSparePartsController,
  SparePartsController,
} from './spare-parts.controller.js';
import {
  OrganizationSparePartsSyncController,
  SparePartsSyncController,
} from './spare-parts-sync.controller.js';
import { SparePartsSyncService } from './spare-parts-sync.service.js';
import { SparePartsService } from './spare-parts.service.js';
import {
  SparePartSyncThrottlerGuard,
  SparePartSyncTokenGuard,
} from './sync/sync-token.guard.js';

/** Pièces détachées proposées par les services techniques de CHR (F31). */
@Module({
  imports: [AuditModule, FilesModule, GeocodingModule, OrganizationsModule],
  controllers: [
    OrganizationSparePartsController,
    OrganizationSparePartsSyncController,
    SparePartsController,
    SparePartsSyncController,
  ],
  providers: [
    SparePartsService,
    SparePartsSyncService,
    SparePartSyncTokenGuard,
    SparePartSyncThrottlerGuard,
  ],
})
export class SparePartsModule {}
