import { Module } from '@nestjs/common';
import { DatabaseModule } from '../core/database/database.module.js';
import { IdempotencyModule } from '../core/idempotency/idempotency.module.js';
import { DispatchModule } from '../modules/dispatch/dispatch.module.js';
import { DispatchProcessor } from '../modules/dispatch/dispatch.processor.js';
import { MailProcessor } from '../modules/mail/mail.processor.js';
import { MailModule } from '../modules/mail/mail.module.js';
import { MaintenanceProcessor } from '../modules/notifications/maintenance.processor.js';
import { NotificationsModule } from '../modules/notifications/notifications.module.js';
import { QuotesProcessor } from '../modules/quotes/quotes.processor.js';
import { QuotesModule } from '../modules/quotes/quotes.module.js';

/**
 * Processus worker (service Cloud Run my-api-worker, ADR 0010) : même image que l'API, lancé par
 * `node dist/main.js` avec APP_PROCESS=worker (src/worker.ts, sans route HTTP métier). Il traite les files Redis :
 * - « mail » : envoi des e-mails par SendGrid ;
 * - « maintenance » : tâches planifiées (alertes des justificatifs chaque matin) ;
 * - « dispatch » : avancement des vagues de diffusion des demandes, chaque minute (F14, ADR 0011) ;
 * - « quotes » : délais des devis (choix du restaurateur, planification), chaque minute (F15, ADR 0012).
 * Les modules importés déclarent des contrôleurs : Nest construit aussi leurs intercepteurs, d'où les modules
 * globaux de l'API (base, idempotence). Sans eux, le worker s'arrête avant d'ouvrir son port de santé.
 */
@Module({
  imports: [
    DatabaseModule,
    IdempotencyModule,
    MailModule,
    NotificationsModule,
    DispatchModule,
    QuotesModule,
  ],
  providers: [
    MailProcessor,
    MaintenanceProcessor,
    DispatchProcessor,
    QuotesProcessor,
  ],
})
export class WorkerModule {}
