import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { AdminPricingController } from './admin-pricing.controller.js';
import { PricingService } from './pricing.service.js';

/** Tarification du déplacement (F13 B) : barème versionné, calcul des frais. */
@Module({
  imports: [AuditModule],
  controllers: [AdminPricingController],
  providers: [PricingService],
  exports: [PricingService],
})
export class PricingModule {}
