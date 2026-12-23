import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { Queue, Worker } from 'bullmq';
import {
  FILES_QUEUE,
  resolveRedisOptions,
} from '../../core/queue/redis-config.js';
import {
  attachSweepHeartbeat,
  SchedulerGuard,
} from '../../core/queue/scheduler-guard.js';
import { FileScanFeature } from '../files/file-scan-config.js';
import { FILE_SCAN_JOB } from '../files/file-scan-queue.js';
import { FileScanService } from '../files/file-scan.service.js';
import { InfectedFileAlerts } from './infected-file-alerts.service.js';

export const FILE_SCAN_SWEEP_EVERY_MS = 5 * 60_000;

/**
 * Analyse antivirus (worker my-api-worker, ADR 0028) : après chaque dépôt et toutes les 5 minutes. File à part :
 * le réveil du service d'analyse peut durer une minute et ne doit pas retarder les autres tâches.
 */
@Injectable()
export class FileScanProcessor implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(FileScanProcessor.name);
  private queue?: Queue;
  private worker?: Worker;
  private schedulers?: SchedulerGuard;

  constructor(
    private readonly feature: FileScanFeature,
    private readonly scans: FileScanService,
    private readonly alerts: InfectedFileAlerts,
  ) {}

  async onModuleInit(): Promise<void> {
    if (!this.feature.enabled) {
      this.logger.warn(
        'FILE_SCANNER_URL absente : fichiers non analysés (Terraform pas encore appliqué, ADR 0028).',
      );
      return;
    }
    const connection = resolveRedisOptions();
    if (!connection) return;
    this.queue = new Queue(FILES_QUEUE, { connection });
    this.schedulers = new SchedulerGuard(
      this.queue,
      [
        {
          id: FILE_SCAN_JOB,
          repeat: { every: FILE_SCAN_SWEEP_EVERY_MS },
          opts: { removeOnComplete: true, removeOnFail: 100 },
        },
      ],
      this.logger,
    );
    await this.schedulers.start();
    this.worker = new Worker(
      FILES_QUEUE,
      () => this.scans.run((file) => this.alerts.send(file)),
      { connection, concurrency: 1 },
    );
    attachSweepHeartbeat(this.worker, FILES_QUEUE, this.logger);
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
