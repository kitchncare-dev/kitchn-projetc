import { Logger } from '@nestjs/common';
import { Queue, type RedisOptions } from 'bullmq';
import { FILES_QUEUE } from '../../core/queue/redis-config.js';

/** Tâche « analyser les fichiers en attente » : même nom pour le dépôt d'un fichier et pour le balayage. */
export const FILE_SCAN_JOB = 'file-scan';
/** Laisse la transaction du dépôt se terminer ; si elle dure plus, le balayage suivant prend le fichier. */
const DELAY_MS = 2_000;

/** Demande d'analyse après un dépôt (ADR 0028). Une demande perdue est rattrapée par le balayage du worker. */
export abstract class FileScanQueue {
  abstract request(): void;
  close(): Promise<void> {
    return Promise.resolve();
  }
}

export class NoopFileScanQueue extends FileScanQueue {
  request(): void {}
}

export class BullMqFileScanQueue extends FileScanQueue {
  private readonly logger = new Logger(BullMqFileScanQueue.name);
  private readonly queue: Queue;

  constructor(connection: RedisOptions) {
    super();
    this.queue = new Queue(FILES_QUEUE, { connection });
  }

  /** Sans attendre Redis : le dépôt du fichier ne dépend pas de lui. */
  request(): void {
    this.queue
      .add(
        FILE_SCAN_JOB,
        {},
        { delay: DELAY_MS, removeOnComplete: true, removeOnFail: 100 },
      )
      .catch((error: unknown) =>
        this.logger.warn(
          `Analyse non demandée, le balayage la fera : ${error instanceof Error ? error.message : 'erreur'}`,
        ),
      );
  }

  override close(): Promise<void> {
    return this.queue.close();
  }
}
