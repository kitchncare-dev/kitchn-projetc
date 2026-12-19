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
import { MailOutbox, OutboxUnreadableError } from './mail-outbox.js';
import { MAIL_ATTEMPTS, type MailJobData } from './mail-queue.js';
import { MailDeliveryError, Mailer, type MailMessage } from './mailer.js';

/** Délai de BullMQ avant l'essai suivant (exponentiel, 30 s, 1 min, 2 min…), pour la boîte d'envoi. */
export function nextAttemptDelayMs(attemptNumber: number): number {
  return 30_000 * 2 ** Math.max(0, attemptNumber - 1);
}

type MailJob = Pick<Job<MailJobData>, 'data' | 'attemptsMade'> & {
  opts: { attempts?: number };
};

/**
 * Traite un e-mail de la file : un refus définitif du fournisseur n'est pas retenté.
 * Tâche de la boîte d'envoi (ADR 0024) : l'e-mail est relu en base ; déjà envoyé ou en échec, il est ignoré ;
 * chaque essai est noté (envoyé, essai suivant attendu, échec définitif).
 */
export async function processMailJob(
  mailer: Mailer,
  outbox: Pick<MailOutbox, 'load' | 'markSent' | 'markRetry' | 'markFailed'>,
  job: MailJob,
  now: () => Date = () => new Date(),
): Promise<void> {
  if (!('outboxId' in job.data)) return sendLegacy(mailer, job.data);
  const id = job.data.outboxId;
  let email;
  try {
    email = await outbox.load(id);
  } catch (error) {
    // Contenu indéchiffrable (clé changée) : jamais lisible, inutile de réessayer
    if (error instanceof OutboxUnreadableError) {
      await outbox.markFailed(id, 'contenu illisible');
      throw new UnrecoverableError('Contenu de la boîte d’envoi illisible');
    }
    throw error;
  }
  if (!email) return;
  try {
    await mailer.send(email.message);
  } catch (error) {
    const reason = error instanceof Error ? error.message : 'erreur';
    const attemptNumber = job.attemptsMade + 1;
    const final =
      (error instanceof MailDeliveryError && !error.retryable) ||
      attemptNumber >= (job.opts.attempts ?? MAIL_ATTEMPTS);
    if (final) {
      await outbox.markFailed(id, reason);
      throw new UnrecoverableError(reason);
    }
    await outbox.markRetry(
      id,
      new Date(now().getTime() + nextAttemptDelayMs(attemptNumber)),
      reason,
    );
    throw error;
  }
  await outbox.markSent(id);
}

/** Tâche déposée avant la boîte d'envoi : l'e-mail complet est dans Redis. */
async function sendLegacy(mailer: Mailer, message: MailMessage): Promise<void> {
  try {
    await mailer.send(message);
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
  private worker?: Worker<MailJobData>;

  constructor(
    private readonly mailer: Mailer,
    private readonly outbox: MailOutbox,
  ) {}

  onModuleInit(): void {
    const connection = resolveRedisOptions();
    if (!connection) {
      this.logger.warn('Pas de Redis : worker des e-mails non démarré.');
      return;
    }
    this.worker = new Worker<MailJobData>(
      MAIL_QUEUE,
      (job) => processMailJob(this.mailer, this.outbox, job),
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
