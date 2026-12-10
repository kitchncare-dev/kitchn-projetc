import { Module } from '@nestjs/common';
import { DispatchModule } from '../dispatch/dispatch.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { ReviewsController } from './reviews.controller.js';
import { ReviewsService } from './reviews.service.js';

/**
 * Avis et qualité de service (F23) : note du restaurateur sur une intervention clôturée (ponctualité,
 * efficacité et compétence) et commentaire facultatif. Le suivi de qualité par technicien (F26) s'appuiera dessus.
 */
@Module({
  imports: [DispatchModule, OrganizationsModule],
  controllers: [ReviewsController],
  providers: [ReviewsService],
  exports: [ReviewsService],
})
export class ReviewsModule {}
