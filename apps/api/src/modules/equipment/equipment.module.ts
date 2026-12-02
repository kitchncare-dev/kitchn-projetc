import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { EquipmentScopeResolvers } from './equipment-scope.resolvers.js';
import { EquipmentController } from './equipment.controller.js';
import { EquipmentService } from './equipment.service.js';
import { LibrariesController } from './libraries.controller.js';
import { LibrariesService } from './libraries.service.js';

/** Bibliothèques et équipements (F08). */
@Module({
  imports: [AuditModule, CatalogModule, OrganizationsModule],
  controllers: [LibrariesController, EquipmentController],
  providers: [LibrariesService, EquipmentService, EquipmentScopeResolvers],
  exports: [EquipmentService],
})
export class EquipmentModule {}
