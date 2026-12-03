import {
  Injectable,
  Logger,
  type OnApplicationShutdown,
  type OnModuleInit,
} from '@nestjs/common';
import { UnrecoverableError, Worker, type Job } from 'bullmq';
import {
  MAIL_QUEUE,
  resolveRedisOptions,
} from '../../core/queue/redis-config.js';
import { MailDeliveryError, Mailer, type MailMessage } from './mailer.js';

/** Traite un e-mail de la file : un refus définitif du fournisseur n'est pas retenté. */
export async function processMailJob(
  mailer: Mailer,
  job: Pick<Job<MailMessage>, 'data'>,
): Promise<void> {
  try {
    await mailer.send(job.data);
  } catch (error) {
    if (error instanceof MailDeliveryError && !error.retryable)
      throw new UnrecoverableError(error.message);
    throw error;
  }
}

/** Worker BullMQ des e-mails (service my-api-worker uniquement, ADR 0010). */
@Injectable()
export class MailProcessor implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(MailProcessor.name);
  private worker?: Worker<MailMessage>;

  constructor(private readonly mailer: Mailer) {}

  onModuleInit(): void {
    const connection = resolveRedisOptions();
    if (!connection) {
      this.logger.warn('Pas de Redis : worker des e-mails non démarré.');
      return;
    }
    this.worker = new Worker<MailMessage>(
      MAIL_QUEUE,
      (job) => processMailJob(this.mailer, job),
      { connection, concurrency: 5 },
    );
    this.worker.on('failed', (job, error) =>
      // Ni adresse ni contenu dans les journaux
      this.logger.error(
        `E-mail « ${job?.name ?? '?'} » (tâche ${job?.id ?? '?'}, essai ${job?.attemptsMade ?? 0}) : ${error.message}`,
      ),
    );
  }

  async onApplicationShutdown(): Promise<void> {
    await this.worker?.close();
  }
}
