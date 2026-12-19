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
  DISPATCH_QUEUE,
  resolveRedisOptions,
} from '../../core/queue/redis-config.js';
import { AssignmentsService } from './assignments.service.js';
import { DispatchService } from './dispatch.service.js';

export const DISPATCH_SWEEP_JOB = 'dispatch-sweep';
/** Avancement des vagues : chaque minute (une seule exécution même avec plusieurs instances). */
export const DISPATCH_SWEEP_EVERY_MS = 60_000;
/** Effacement des positions des affectations terminées depuis plus de 48 h (R05 g) : chaque heure, à la 40e minute. */
/** Contrôle du retard des techniciens en route (R24) : chaque minute. */
export const ARRIVAL_WATCH_JOB = 'arrival-watch';
export const POSITIONS_PURGE_JOB = 'positions-purge';
export const POSITIONS_PURGE_CRON = '40 * * * *';

/** Tâche périodique de la diffusion (worker my-api-worker, ADR 0010 et 0011). */
@Injectable()
export class DispatchProcessor implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(DispatchProcessor.name);
  private queue?: Queue;
  private worker?: Worker;
  private schedulers?: SchedulerGuard;

  constructor(
    private readonly dispatch: DispatchService,
    private readonly assignments: AssignmentsService,
  ) {}

  async onModuleInit(): Promise<void> {
    const connection = resolveRedisOptions();
    if (!connection) {
      this.logger.warn('Pas de Redis : avancement des vagues non démarré.');
      return;
    }
    this.queue = new Queue(DISPATCH_QUEUE, { connection });
    this.schedulers = new SchedulerGuard(
      this.queue,
      [
        {
          id: DISPATCH_SWEEP_JOB,
          repeat: { every: DISPATCH_SWEEP_EVERY_MS },
          opts: { removeOnComplete: true, removeOnFail: 100 },
        },
        {
          id: ARRIVAL_WATCH_JOB,
          repeat: { every: DISPATCH_SWEEP_EVERY_MS },
          opts: { removeOnComplete: true, removeOnFail: 100 },
        },
        {
          id: POSITIONS_PURGE_JOB,
          repeat: { pattern: POSITIONS_PURGE_CRON, tz: 'Europe/Paris' },
          opts: {
            attempts: 3,
            backoff: { type: 'exponential', delay: 60_000 },
            removeOnComplete: true,
            removeOnFail: 100,
          },
        },
      ],
      this.logger,
    );
    await this.schedulers.start();
    this.worker = new Worker(
      DISPATCH_QUEUE,
      async (job) => {
        if (job.name === DISPATCH_SWEEP_JOB) return this.dispatch.sweep();
        if (job.name === ARRIVAL_WATCH_JOB)
          return this.assignments.watchArrivals();
        if (job.name === POSITIONS_PURGE_JOB)
          return this.assignments.purgeEndedPositions();
        this.logger.warn(`Tâche inconnue ignorée : ${job.name}`);
        return undefined;
      },
      { connection, concurrency: 1 },
    );
    attachSweepHeartbeat(this.worker, DISPATCH_QUEUE, this.logger);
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
