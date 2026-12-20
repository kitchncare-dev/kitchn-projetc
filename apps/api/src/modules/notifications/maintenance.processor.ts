import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  attachSweepHeartbeat,
  SchedulerGuard,
} from '../../core/queue/scheduler-guard.js';
import {
  MAINTENANCE_QUEUE,
  resolveRedisOptions,
} from '../../core/queue/redis-config.js';
import { DocumentAlertsService } from './document-alerts.service.js';
import { NotificationsService } from './notifications.service.js';

/** Tâche quotidienne des alertes de justificatifs : 7 h, heure de Paris. */
export const DOCUMENT_ALERTS_JOB = 'technician-document-alerts';
export const DOCUMENT_ALERTS_CRON = '0 7 * * *';
/** Effacement quotidien des notifications supprimées depuis plus de 2 jours : 3 h 20, heure de Paris. */
export const NOTIFICATIONS_PURGE_JOB = 'notifications-purge';
export const NOTIFICATIONS_PURGE_CRON = '20 3 * * *';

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
  private schedulers?: SchedulerGuard;

  constructor(
    private readonly documentAlerts: DocumentAlertsService,
    private readonly notifications: NotificationsService,
  ) {}

  async onModuleInit(): Promise<void> {
    const connection = resolveRedisOptions();
    if (!connection) {
      this.logger.warn('Pas de Redis : tâches planifiées non démarrées.');
      return;
    }
    this.queue = new Queue(MAINTENANCE_QUEUE, { connection });
    this.schedulers = new SchedulerGuard(
      this.queue,
      [
        {
          id: DOCUMENT_ALERTS_JOB,
          repeat: { pattern: DOCUMENT_ALERTS_CRON, tz: 'Europe/Paris' },
          opts: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 60_000 },
          },
        },
        {
          id: NOTIFICATIONS_PURGE_JOB,
          repeat: { pattern: NOTIFICATIONS_PURGE_CRON, tz: 'Europe/Paris' },
          opts: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 60_000 },
          },
        },
      ],
      this.logger,
    );
    await this.schedulers.start();
    this.logger.log(
      `Tâches planifiées « ${DOCUMENT_ALERTS_JOB} » (${DOCUMENT_ALERTS_CRON}) et « ${NOTIFICATIONS_PURGE_JOB} » (${NOTIFICATIONS_PURGE_CRON}), Europe/Paris.`,
    );
    this.worker = new Worker(
      MAINTENANCE_QUEUE,
      async (job) => {
        if (job.name === DOCUMENT_ALERTS_JOB) return this.documentAlerts.run();
        if (job.name === NOTIFICATIONS_PURGE_JOB)
          return this.notifications.purgeDeleted();
        this.logger.warn(`Tâche inconnue ignorée : ${job.name}`);
        return undefined;
      },
      { connection, concurrency: 1 },
    );
    attachSweepHeartbeat(this.worker, MAINTENANCE_QUEUE, this.logger);
    this.worker.on('failed', (job, error) =>
      this.logger.error(
        `Tâche ${job?.name ?? '?'} en échec : ${error.message}`,
      ),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    this.schedulers?.stop();
    await this.worker?.close();
    await this.queue?.close();
  }
}
