import { Module } from '@nestjs/common';
import { EquipmentModule } from '../equipment/equipment.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { PricingModule } from '../pricing/pricing.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ServiceRequestScopeResolver } from './service-request-scope.resolver.js';
import { ServiceRequestsController } from './service-requests.controller.js';
import { ServiceRequestsService } from './service-requests.service.js';

/** Demandes d'intervention (F13 A : création, pièces jointes, envoi, annulation, historique des statuts). */
@Module({
  imports: [
    EquipmentModule,
    FilesModule,
    NotificationsModule,
    OrganizationsModule,
    PricingModule,
  ],
  controllers: [ServiceRequestsController],
  providers: [ServiceRequestsService, ServiceRequestScopeResolver],
  exports: [ServiceRequestsService],
})
export class RequestsModule {}
