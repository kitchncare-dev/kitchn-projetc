import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  QUOTES_QUEUE,
  resolveRedisOptions,
} from '../../core/queue/redis-config.js';
import { QuotesService } from './quotes.service.js';

export const QUOTES_SWEEP_JOB = 'quotes-sweep';
/** Délais des devis : chaque minute (une seule exécution même avec plusieurs instances). */
export const QUOTES_SWEEP_EVERY_MS = 60_000;

/** Tâche périodique des devis (worker my-api-worker, ADR 0010 et 0012). */
@Injectable()
export class QuotesProcessor implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(QuotesProcessor.name);
  private queue?: Queue;
  private worker?: Worker;

  constructor(private readonly quotes: QuotesService) {}

  async onModuleInit(): Promise<void> {
    const connection = resolveRedisOptions();
    if (!connection) {
      this.logger.warn('Pas de Redis : délais des devis non appliqués.');
      return;
    }
    this.queue = new Queue(QUOTES_QUEUE, { connection });
    await this.queue.upsertJobScheduler(
      QUOTES_SWEEP_JOB,
      { every: QUOTES_SWEEP_EVERY_MS },
      {
        name: QUOTES_SWEEP_JOB,
        opts: { removeOnComplete: true, removeOnFail: 100 },
      },
    );
    this.worker = new Worker(
      QUOTES_QUEUE,
      async (job) => {
        if (job.name === QUOTES_SWEEP_JOB) return this.quotes.sweep();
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
