import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  INTERVENTIONS_QUEUE,
  resolveRedisOptions,
} from '../../core/queue/redis-config.js';
import { InterventionsService } from './interventions.service.js';

export const INTERVENTIONS_REMIND_JOB = 'interventions-remind';
/** Relances des interventions (R22) : vérifiées toutes les 5 minutes. */
export const INTERVENTIONS_REMIND_EVERY_MS = 5 * 60_000;

/** Tâche périodique des interventions (worker my-api-worker, ADR 0010 et 0014). */
@Injectable()
export class InterventionsProcessor
  implements OnModuleInit, OnApplicationShutdown
{
  private readonly logger = new Logger(InterventionsProcessor.name);
  private queue?: Queue;
  private worker?: Worker;

  constructor(private readonly interventions: InterventionsService) {}

  async onModuleInit(): Promise<void> {
    const connection = resolveRedisOptions();
    if (!connection) {
      this.logger.warn(
        'Pas de Redis : relances des interventions désactivées.',
      );
      return;
    }
    this.queue = new Queue(INTERVENTIONS_QUEUE, { connection });
    await this.queue.upsertJobScheduler(
      INTERVENTIONS_REMIND_JOB,
      { every: INTERVENTIONS_REMIND_EVERY_MS },
      {
        name: INTERVENTIONS_REMIND_JOB,
        opts: { removeOnComplete: true, removeOnFail: 100 },
      },
    );
    this.worker = new Worker(
      INTERVENTIONS_QUEUE,
      async (job) => {
        if (job.name === INTERVENTIONS_REMIND_JOB)
          return this.interventions.remind();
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
