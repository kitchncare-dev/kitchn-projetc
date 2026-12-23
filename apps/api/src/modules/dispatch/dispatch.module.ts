import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { ClientTechniciansModule } from '../client-technicians/client-technicians.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import { TechniciansModule } from '../technicians/technicians.module.js';
import { AdminDispatchController } from './admin-dispatch.controller.js';
import { AssignmentScopeResolver } from './assignment-scope.resolver.js';
import { AssignmentsController } from './assignments.controller.js';
import { AssignmentsService } from './assignments.service.js';
import { DispatchSettingsService } from './dispatch-settings.service.js';
import { DispatchService } from './dispatch.service.js';
import { OfferScopeResolver } from './offer-scope.resolver.js';
import { OffersController } from './offers.controller.js';
import { OffersService } from './offers.service.js';
import { StartCodesController } from './start-codes.controller.js';
import { StartCodesService } from './start-codes.service.js';
import { MissionMapController } from './mission-map.controller.js';
import { MissionMapService } from './mission-map.service.js';

/**
 * Diffusion des demandes (F14) : vagues par zone, propositions aux techniciens, affectation au premier qui
 * accepte, relance plus chère ; affectations (départ, arrivée sur place). La tâche périodique (DispatchProcessor) est déclarée par le worker.
 */
import { TeamDispatchController } from './team-dispatch.controller.js';
import { TeamDispatchService } from './team-dispatch.service.js';

@Module({
  imports: [
    AuditModule,
    ClientTechniciansModule,
    NotificationsModule,
    OrganizationsModule,
    RequestsModule,
    TechniciansModule,
  ],
  controllers: [
    OffersController,
    AssignmentsController,
    AdminDispatchController,
    StartCodesController,
    MissionMapController,
    TeamDispatchController,
  ],
  providers: [
    AssignmentsService,
    AssignmentScopeResolver,
    DispatchService,
    DispatchSettingsService,
    OffersService,
    OfferScopeResolver,
    StartCodesService,
    MissionMapService,
    TeamDispatchService,
  ],
  exports: [DispatchService, AssignmentsService, StartCodesService],
})
export class DispatchModule {}
