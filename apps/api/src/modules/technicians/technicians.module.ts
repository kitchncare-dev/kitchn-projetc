import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { FilesModule } from '../files/files.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { AdminTechniciansController } from './admin-technicians.controller.js';
import { AdminTechniciansService } from './admin-technicians.service.js';
import { DocumentTypesService } from './document-types.service.js';
import { MeTechnicianController } from './me-technician.controller.js';
import { TechniciansService } from './technicians.service.js';

/** Techniciens (F10) : inscription en indépendant, justificatifs, validation par l'administration. */
@Module({
  imports: [AuditModule, FilesModule, OrganizationsModule],
  controllers: [MeTechnicianController, AdminTechniciansController],
  providers: [
    TechniciansService,
    AdminTechniciansService,
    DocumentTypesService,
  ],
  exports: [TechniciansService],
})
export class TechniciansModule {}
