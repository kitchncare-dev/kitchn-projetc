import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FilesModule } from '../files/files.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { EquipmentDocumentsController } from './documents.controller.js';
import { EquipmentDocumentsService } from './documents.service.js';
import { EquipmentScopeResolvers } from './equipment-scope.resolvers.js';
import { EquipmentController } from './equipment.controller.js';
import { EquipmentService } from './equipment.service.js';
import { EquipmentHistoryController } from './history.controller.js';
import { EquipmentHistoryService } from './history.service.js';
import { LibrariesController } from './libraries.controller.js';
import { LibrariesService } from './libraries.service.js';
import { PlateReadingsController } from './plate/plate-readings.controller.js';
import { PlateReadingsService } from './plate/plate-readings.service.js';
import {
  DisabledPlateReader,
  HttpPlateReader,
  PlateReader,
  resolvePlateReaderUrl,
} from './plate/plate-reader.js';

/** Bibliothèques, équipements, photos et documents (F08), historique technique (F09), lecture des plaques (F32). */
@Module({
  imports: [AuditModule, CatalogModule, FilesModule, OrganizationsModule],
  controllers: [
    LibrariesController,
    EquipmentController,
    EquipmentDocumentsController,
    EquipmentHistoryController,
    PlateReadingsController,
  ],
  providers: [
    LibrariesService,
    EquipmentService,
    EquipmentDocumentsService,
    EquipmentHistoryService,
    EquipmentScopeResolvers,
    PlateReadingsService,
    // Lecture des plaques (ADR 0030) : service plate-reader s'il est déployé, sinon 503 et saisie à la main
    {
      provide: PlateReader,
      useFactory: (): PlateReader => {
        const url = resolvePlateReaderUrl();
        return url ? new HttpPlateReader(url) : new DisabledPlateReader();
      },
    },
  ],
  exports: [EquipmentService, EquipmentHistoryService],
})
export class EquipmentModule {}
