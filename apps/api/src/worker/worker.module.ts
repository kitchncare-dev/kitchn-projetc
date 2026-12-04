import { Module } from '@nestjs/common';
import { DatabaseModule } from '../core/database/database.module.js';
import { MailProcessor } from '../modules/mail/mail.processor.js';
import { MailModule } from '../modules/mail/mail.module.js';
import { MaintenanceProcessor } from '../modules/notifications/maintenance.processor.js';
import { NotificationsModule } from '../modules/notifications/notifications.module.js';

/**
 * Processus worker (service Cloud Run my-api-worker, ADR 0010) : même image que l'API, lancé par
 * `node dist/main.js` avec APP_PROCESS=worker (src/worker.ts, sans route HTTP métier). Il traite les files Redis :
 * - « mail » : envoi des e-mails par SendGrid ;
 * - « maintenance » : tâches planifiées (alertes des justificatifs chaque matin).
 */
@Module({
  imports: [DatabaseModule, MailModule, NotificationsModule],
  providers: [MailProcessor, MaintenanceProcessor],
})
export class WorkerModule {}
