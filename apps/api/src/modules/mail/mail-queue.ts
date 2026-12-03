import { Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { RedisOptions } from 'bullmq';
import { MAIL_QUEUE } from '../../core/queue/redis-config.js';
import { Mailer, type MailMessage } from './mailer.js';

/** Tentatives d'envoi d'un e-mail, avec attente croissante (30 s, 1 min, 2 min, 4 min…). */
export const MAIL_ATTEMPTS = 8;

/**
 * File des e-mails (ADR 0010) : la requête HTTP dépose l'e-mail, le worker (my-api-worker) l'envoie et le
 * retente. Sans Redis (local, test, CI), l'e-mail est envoyé sur place.
 */
export abstract class MailQueue {
  abstract enqueue(message: MailMessage): Promise<void>;
}

/** Envoi sur place, sans file (local, test, CI) : un échec est journalisé, jamais renvoyé à l'appelant. */
export class InlineMailQueue extends MailQueue {
  private readonly logger = new Logger('InlineMailQueue');

  constructor(private readonly mailer: Mailer) {
    super();
  }

  async enqueue(message: MailMessage): Promise<void> {
    try {
      await this.mailer.send(message);
    } catch (error) {
      this.logger.error(
        `E-mail « ${message.category} » non envoyé : ${error instanceof Error ? error.message : 'erreur'}`,
      );
    }
  }
}

/**
 * File BullMQ sur Redis. Le contenu (qui peut porter un jeton à usage unique) est retiré de Redis dès l'envoi
 * réussi, et au bout d'un jour en cas d'échec définitif.
 */
export class BullMqMailQueue extends MailQueue {
  readonly queue: Queue<MailMessage>;

  constructor(connection: RedisOptions) {
    super();
    this.queue = new Queue<MailMessage>(MAIL_QUEUE, {
      connection,
      defaultJobOptions: {
        attempts: MAIL_ATTEMPTS,
        backoff: { type: 'exponential', delay: 30_000 },
        removeOnComplete: true,
        removeOnFail: { age: 24 * 3600 },
      },
    });
  }

  async enqueue(message: MailMessage): Promise<void> {
    await this.queue.add(message.category, message);
  }

  close(): Promise<void> {
    return this.queue.close();
  }
}
