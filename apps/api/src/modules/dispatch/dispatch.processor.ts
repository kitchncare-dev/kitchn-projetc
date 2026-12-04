import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  DISPATCH_QUEUE,
  resolveRedisOptions,
} from '../../core/queue/redis-config.js';
import { DispatchService } from './dispatch.service.js';

export const DISPATCH_SWEEP_JOB = 'dispatch-sweep';
/** Avancement des vagues : chaque minute (une seule exécution même avec plusieurs instances). */
export const DISPATCH_SWEEP_EVERY_MS = 60_000;

/** Tâche périodique de la diffusion (worker my-api-worker, ADR 0010 et 0011). */
@Injectable()
export class DispatchProcessor implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(DispatchProcessor.name);
  private queue?: Queue;
  private worker?: Worker;

  constructor(private readonly dispatch: DispatchService) {}

  async onModuleInit(): Promise<void> {
    const connection = resolveRedisOptions();
    if (!connection) {
      this.logger.warn('Pas de Redis : avancement des vagues non démarré.');
      return;
    }
    this.queue = new Queue(DISPATCH_QUEUE, { connection });
    await this.queue.upsertJobScheduler(
      DISPATCH_SWEEP_JOB,
      { every: DISPATCH_SWEEP_EVERY_MS },
      {
        name: DISPATCH_SWEEP_JOB,
        opts: { removeOnComplete: true, removeOnFail: 100 },
      },
    );
    this.worker = new Worker(
      DISPATCH_QUEUE,
      async (job) => {
        if (job.name === DISPATCH_SWEEP_JOB) return this.dispatch.sweep();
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
