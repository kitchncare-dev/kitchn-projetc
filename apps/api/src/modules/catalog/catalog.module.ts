import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AdminCatalogController } from './admin-catalog.controller.js';
import { AttributeDefinitionsService } from './attribute-definitions.service.js';
import { CatalogController } from './catalog.controller.js';
import { CatalogService } from './catalog.service.js';

/** Catalogue de référence Chaud / Froid (F07). CatalogService est exporté pour les équipements (F08). */
@Module({
  imports: [AuditModule],
  controllers: [CatalogController, AdminCatalogController],
  providers: [CatalogService, AttributeDefinitionsService],
  exports: [CatalogService],
})
export class CatalogModule {}
