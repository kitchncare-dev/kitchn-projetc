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

/** Bibliothèques, équipements, photos et documents (F08) et historique technique (F09). */
@Module({
  imports: [AuditModule, CatalogModule, FilesModule, OrganizationsModule],
  controllers: [
    LibrariesController,
    EquipmentController,
    EquipmentDocumentsController,
    EquipmentHistoryController,
  ],
  providers: [
    LibrariesService,
    EquipmentService,
    EquipmentDocumentsService,
    EquipmentHistoryService,
    EquipmentScopeResolvers,
  ],
  exports: [EquipmentService, EquipmentHistoryService],
})
export class EquipmentModule {}
