import { Module } from '@nestjs/common';
import { MailModule } from '../mail/mail.module.js';
import { TechniciansModule } from '../technicians/technicians.module.js';
import { DocumentAlertsService } from './document-alerts.service.js';
import { NotificationsController } from './notifications.controller.js';
import { NotificationsService } from './notifications.service.js';

/** Notifications (F12) : centre interne, e-mails associés, alertes des justificatifs des techniciens. */
@Module({
  imports: [MailModule, TechniciansModule],
  controllers: [NotificationsController],
  providers: [NotificationsService, DocumentAlertsService],
  exports: [NotificationsService, DocumentAlertsService],
})
export class NotificationsModule {}
