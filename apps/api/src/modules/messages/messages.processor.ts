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
  MESSAGES_QUEUE,
  resolveRedisOptions,
} from '../../core/queue/redis-config.js';
import { MessageHoldsService } from './message-holds.service.js';

export const MESSAGES_SWEEP_JOB = 'messages-sweep';
/** Messages en attente à échéance : toutes les 10 s, pour partir au plus près de l'échéance (une seule exécution même avec plusieurs instances). */
export const MESSAGES_SWEEP_EVERY_MS = 10_000;

/** Départ des messages retenus (F22), dans le worker my-api-worker (ADR 0010). */
@Injectable()
export class MessagesProcessor implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(MessagesProcessor.name);
  private queue?: Queue;
  private worker?: Worker;
  private schedulers?: SchedulerGuard;

  constructor(private readonly holds: MessageHoldsService) {}

  async onModuleInit(): Promise<void> {
    const connection = resolveRedisOptions();
    if (!connection) {
      this.logger.warn('Pas de Redis : messages en attente non envoyés.');
      return;
    }
    this.queue = new Queue(MESSAGES_QUEUE, { connection });
    this.schedulers = new SchedulerGuard(
      this.queue,
      [
        {
          id: MESSAGES_SWEEP_JOB,
          repeat: { every: MESSAGES_SWEEP_EVERY_MS },
          opts: { removeOnComplete: true, removeOnFail: 100 },
        },
      ],
      this.logger,
    );
    await this.schedulers.start();
    this.worker = new Worker(
      MESSAGES_QUEUE,
      async (job) => {
        if (job.name === MESSAGES_SWEEP_JOB) return this.holds.sweep();
        this.logger.warn(`Tâche inconnue ignorée : ${job.name}`);
        return undefined;
      },
      { connection, concurrency: 1 },
    );
    attachSweepHeartbeat(this.worker, MESSAGES_QUEUE, this.logger);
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
