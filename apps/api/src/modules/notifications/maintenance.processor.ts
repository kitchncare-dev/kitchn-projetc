import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  MAINTENANCE_QUEUE,
  resolveRedisOptions,
} from '../../core/queue/redis-config.js';
import { DocumentAlertsService } from './document-alerts.service.js';

/** Tâche quotidienne des alertes de justificatifs : 7 h, heure de Paris. */
export const DOCUMENT_ALERTS_JOB = 'technician-document-alerts';
export const DOCUMENT_ALERTS_CRON = '0 7 * * *';

/**
 * Tâches planifiées (service my-api-worker, ADR 0010) : planificateur BullMQ (une seule exécution par échéance,
 * même avec plusieurs instances) et worker de la file « maintenance ».
 */
@Injectable()
export class MaintenanceProcessor
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(MaintenanceProcessor.name);
  private queue?: Queue;
  private worker?: Worker;

  constructor(private readonly documentAlerts: DocumentAlertsService) {}

  async onModuleInit(): Promise<void> {
    const connection = resolveRedisOptions();
    if (!connection) {
      this.logger.warn('Pas de Redis : tâches planifiées non démarrées.');
      return;
    }
    this.queue = new Queue(MAINTENANCE_QUEUE, { connection });
    await this.queue.upsertJobScheduler(
      DOCUMENT_ALERTS_JOB,
      { pattern: DOCUMENT_ALERTS_CRON, tz: 'Europe/Paris' },
      {
        name: DOCUMENT_ALERTS_JOB,
        opts: { attempts: 3, backoff: { type: 'exponential', delay: 60_000 } },
      },
    );
    this.logger.log(
      `Tâche planifiée « ${DOCUMENT_ALERTS_JOB} » : ${DOCUMENT_ALERTS_CRON} (Europe/Paris).`,
    );
    this.worker = new Worker(
      MAINTENANCE_QUEUE,
      async (job) => {
        if (job.name === DOCUMENT_ALERTS_JOB) return this.documentAlerts.run();
        this.logger.warn(`Tâche inconnue ignorée : ${job.name}`);
        return undefined;
      },
      { connection, concurrency: 1 },
    );
    this.worker.on('failed', (job, error) =>
      this.logger.error(
        `Tâche ${job?.name ?? '?'} en échec : ${error.message}`,
      ),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
    await this.queue?.close();
  }
}
