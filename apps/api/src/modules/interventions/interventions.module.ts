import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DispatchModule } from '../dispatch/dispatch.module.js';
import { EquipmentModule } from '../equipment/equipment.module.js';
import { FilesModule } from '../files/files.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { QuotesModule } from '../quotes/quotes.module.js';
import { RequestsModule } from '../requests/requests.module.js';
import {
  FinalPriceController,
  InterventionsController,
} from './interventions.controller.js';
import { InterventionsService } from './interventions.service.js';
import { TechnicianInterventionsController } from './technician-interventions.controller.js';

/**
 * Intervention, compte rendu et clôture (F16) : démarrage sur un devis accepté ou planifié (code de démarrage),
 * compte rendu, photos, fin sans validation du restaurateur ; clôture avec le seul rapport de diagnostic. La
 * relance périodique du technicien (InterventionsProcessor, R22) est déclarée par le worker.
 */
@Module({
  imports: [
    AuditModule,
    DispatchModule,
    EquipmentModule,
    FilesModule,
    NotificationsModule,
    OrganizationsModule,
    QuotesModule,
    RequestsModule,
  ],
  controllers: [
    TechnicianInterventionsController,
    InterventionsController,
    FinalPriceController,
  ],
  providers: [InterventionsService],
  exports: [InterventionsService],
})
export class InterventionsModule {}
