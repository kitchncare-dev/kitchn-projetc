import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { FilesModule } from '../files/files.module.js';
import { GeocodingModule } from '../geocoding/geocoding.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { UsersModule } from '../users/users.module.js';
import { EstablishmentsController } from './establishments.controller.js';
import { EstablishmentsService } from './establishments.service.js';
import { InvitationsController } from './invitations.controller.js';
import { InvitationsService } from './invitations.service.js';
import { MeOrganizationsController } from './me-organizations.controller.js';
import { OrganizationAccessGuard } from './organization-access.guard.js';
import { OrganizationAccessService } from './organization-access.service.js';
import { OrganizationsController } from './organizations.controller.js';
import { OrganizationsService } from './organizations.service.js';

/** Organisations, membres, invitations et établissements (F04). */
@Module({
  imports: [AuditModule, FilesModule, GeocodingModule, PermissionsModule, UsersModule],
  controllers: [
    MeOrganizationsController,
    OrganizationsController,
    InvitationsController,
    EstablishmentsController,
  ],
  providers: [
    OrganizationAccessService,
    OrganizationAccessGuard,
    OrganizationsService,
    InvitationsService,
    EstablishmentsService,
  ],
  exports: [
    OrganizationAccessService,
    OrganizationsService,
    EstablishmentsService,
  ],
})
export class OrganizationsModule {}
