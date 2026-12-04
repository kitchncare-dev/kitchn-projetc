import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import { TechniciansModule } from '../technicians/technicians.module.js';
import { AdminDispatchController } from './admin-dispatch.controller.js';
import { DispatchSettingsService } from './dispatch-settings.service.js';
import { DispatchService } from './dispatch.service.js';
import { OfferScopeResolver } from './offer-scope.resolver.js';
import { OffersController } from './offers.controller.js';
import { OffersService } from './offers.service.js';

/**
 * Diffusion des demandes (F14) : vagues par zone, propositions aux techniciens, affectation au premier qui
 * accepte, relance plus chère. La tâche périodique (DispatchProcessor) est déclarée par le worker.
 */
@Module({
  imports: [
    AuditModule,
    NotificationsModule,
    OrganizationsModule,
    RequestsModule,
    TechniciansModule,
  ],
  controllers: [OffersController, AdminDispatchController],
  providers: [
    DispatchService,
    DispatchSettingsService,
    OffersService,
    OfferScopeResolver,
  ],
  exports: [DispatchService],
})
export class DispatchModule {}
