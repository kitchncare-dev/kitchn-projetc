import { Module } from '@nestjs/common';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { FinancesController } from './finances.controller.js';
import { FinancesService } from './finances.service.js';

/** Finances (F17, avant paiement) : lecture des montants engagés, côté restaurateur et côté technicien. */
@Module({
  imports: [OrganizationsModule],
  controllers: [FinancesController],
  providers: [FinancesService],
})
export class FinancesModule {}
