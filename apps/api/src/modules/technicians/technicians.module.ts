import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { CatalogModule } from '../catalog/catalog.module.js';
import { FilesModule } from '../files/files.module.js';
import { GeocodingModule } from '../geocoding/geocoding.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { AdminTechniciansController } from './admin-technicians.controller.js';
import { AdminTechniciansService } from './admin-technicians.service.js';
import { DocumentTypesService } from './document-types.service.js';
import { MeTechnicianCoverageController } from './me-technician-coverage.controller.js';
import { MeTechnicianController } from './me-technician.controller.js';
import { TechnicianCoverageService } from './technician-coverage.service.js';
import { TechniciansService } from './technicians.service.js';

/**
 * Techniciens : inscription en indépendant, justificatifs, validation par l'administration (F10) ;
 * compétences, zone d'intervention et disponibilités (F11).
 * Chargé aussi par le worker (diffusion, notifications) : ne pas y importer AuthModule (JWT_SECRET absente du
 * worker). L'équipe (comptes, mots de passe) est dans TechnicianTeamModule, chargé par l'API seulement.
 */

@Module({
  imports: [
    AuditModule,
    CatalogModule,
    FilesModule,
    GeocodingModule,
    OrganizationsModule,
  ],
  controllers: [
    MeTechnicianController,
    MeTechnicianCoverageController,
    AdminTechniciansController,
  ],
  providers: [
    TechniciansService,
    AdminTechniciansService,
    DocumentTypesService,
    TechnicianCoverageService,
  ],
  exports: [TechniciansService, TechnicianCoverageService],
})
export class TechniciansModule {}
