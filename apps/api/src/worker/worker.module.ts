import { Module } from '@nestjs/common';
import { DatabaseModule } from '../core/database/database.module.js';
import { EventsModule } from '../core/events/events.module.js';
import { IdempotencyModule } from '../core/idempotency/idempotency.module.js';
import { DispatchModule } from '../modules/dispatch/dispatch.module.js';
import { DispatchProcessor } from '../modules/dispatch/dispatch.processor.js';
import { FilesModule } from '../modules/files/files.module.js';
import { MailProcessor } from '../modules/mail/mail.processor.js';
import { MailModule } from '../modules/mail/mail.module.js';
import { FileScanProcessor } from '../modules/notifications/file-scan.processor.js';
import { MaintenanceProcessor } from '../modules/notifications/maintenance.processor.js';
import { NotificationsModule } from '../modules/notifications/notifications.module.js';
import { InterventionsModule } from '../modules/interventions/interventions.module.js';
import { InterventionsProcessor } from '../modules/interventions/interventions.processor.js';
import { MessagesModule } from '../modules/messages/messages.module.js';
import { MessagesProcessor } from '../modules/messages/messages.processor.js';
import { QuotesProcessor } from '../modules/quotes/quotes.processor.js';
import { QuotesModule } from '../modules/quotes/quotes.module.js';

/**
 * Processus worker (service Cloud Run my-api-worker, ADR 0010) : même image que l'API, lancé par
 * `node dist/main.js` avec APP_PROCESS=worker (src/worker.ts, sans route HTTP métier). Il traite les files Redis :
 * - « mail » : envoi des e-mails par SendGrid ;
 * - « maintenance » : tâches planifiées (alertes des justificatifs chaque matin, purges, rétention des médias) ;
 * - « dispatch » : avancement des vagues de diffusion des demandes, chaque minute (F14, ADR 0011) ;
 * - « quotes » : délais des devis (choix du restaurateur, planification), chaque minute (F15, ADR 0012) ;
 * - « interventions » : relance du technicien toutes les 3 h tant que l'intervention n'est pas terminée (F16, R22).
 * - « messages » : départ des messages retenus (numéro peut-être découpé), toutes les 10 s (F22) ;
 * - « files » : analyse antivirus des PDF et des photos HEIC, si le service est déployé (ADR 0028).
 * Les modules importés déclarent des contrôleurs : Nest construit aussi leurs intercepteurs, d'où les modules
 * globaux de l'API (base, temps réel, idempotence). Sans eux, le worker s'arrête avant d'ouvrir son port de santé.
 */
@Module({
  imports: [
    DatabaseModule,
    EventsModule,
    IdempotencyModule,
    MailModule,
    NotificationsModule,
    FilesModule,
    DispatchModule,
    QuotesModule,
    InterventionsModule,
    MessagesModule,
  ],
  providers: [
    MailProcessor,
    MaintenanceProcessor,
    FileScanProcessor,
    DispatchProcessor,
    QuotesProcessor,
    InterventionsProcessor,
    MessagesProcessor,
  ],
})
export class WorkerModule {}
