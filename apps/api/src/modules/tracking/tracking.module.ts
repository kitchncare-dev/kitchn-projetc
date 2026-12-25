import { Module } from '@nestjs/common';
import { MessagesModule } from '../messages/messages.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import { TrackingController } from './tracking.controller.js';
import { TrackingService } from './tracking.service.js';

/** Suivi léger d'une demande (R03, ADR 0027) : ce que l'écran relit pour savoir s'il a changé. */
@Module({
  imports: [MessagesModule, OrganizationsModule, RequestsModule],
  controllers: [TrackingController],
  providers: [TrackingService],
})
export class TrackingModule {}
