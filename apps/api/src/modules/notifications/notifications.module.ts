import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module.js';
import { MailModule } from '../mail/mail.module.js';
import { TechniciansModule } from '../technicians/technicians.module.js';
import { DocumentAlertsService } from './document-alerts.service.js';
import { InfectedFileAlerts } from './infected-file-alerts.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

/** Notifications (F12) : centre interne, e-mails associés, alertes des justificatifs des techniciens. */
@Module({
  imports: [AuditModule, MailModule, TechniciansModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, DocumentAlertsService, InfectedFileAlerts],
  exports: [NotificationsService, DocumentAlertsService, InfectedFileAlerts],
})
export class NotificationsModule {}
