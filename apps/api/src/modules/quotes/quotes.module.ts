import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { DispatchModule } from '../dispatch/dispatch.module.js';
import { EquipmentModule } from '../equipment/equipment.module.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { OrganizationsModule } from '../organizations/organizations.module.js';
import { AdminQuoteSettingsController } from './admin-quote-settings.controller.js';
import { QuoteScopeResolver } from './quote-scope.resolver.js';
import { QuoteSettingsService } from './quote-settings.service.js';
import { QuotesController } from './quotes.controller.js';
import { QuotesService } from './quotes.service.js';
import { TechnicianQuotesController } from './technician-quotes.controller.js';

/**
 * Diagnostic et devis (F15) : rapport rapide du technicien arrivé sur place, devis versionné avec créneaux,
 * choix du restaurateur dans un délai, planification, expiration et réouverture. La tâche périodique des délais
 * (QuotesProcessor) est déclarée par le worker.
 */
@Module({
  imports: [
    AuditModule,
    DispatchModule,
    EquipmentModule,
    NotificationsModule,
    OrganizationsModule,
  ],
  controllers: [
    TechnicianQuotesController,
    QuotesController,
    AdminQuoteSettingsController,
  ],
  providers: [QuotesService, QuoteSettingsService, QuoteScopeResolver],
  exports: [QuotesService],
})
export class QuotesModule {}
