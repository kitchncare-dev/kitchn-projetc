import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DispatchModule } from '../dispatch/dispatch.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import {
  AdminReviewReportsController,
  ReviewableRequestsController,
  ReviewsController,
  TechnicianReviewsController,
} from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

/**
 * Avis et qualité de service (F23) : note du créateur de la demande sur l'intervention clôturée (ponctualité,
 * efficacité et compétence, commentaire), lue en détail par le technicien, qui peut la signaler ; signalements
 * traités par l'administration. Le suivi de qualité par technicien (F26) s'appuiera dessus.
 */
@Module({
  imports: [
    AuditModule,
    DispatchModule,
    NotificationsModule,
    OrganizationsModule,
    RequestsModule,
  ],
  controllers: [
    ReviewsController,
    ReviewableRequestsController,
    TechnicianReviewsController,
    AdminReviewReportsController,
  ],
  providers: [ReviewsService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
