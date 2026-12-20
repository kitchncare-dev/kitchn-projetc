import { Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import type { RedisOptions } from 'bullmq';
import { MAIL_QUEUE } from '../../core/queue/redis-config.js';
import type { MailOutbox } from './mail-outbox.js';
import { Mailer, type MailMessage } from './mailer.js';

/**
 * Contenu d'une tâche de la file « mail » : l'identifiant d'une ligne de la boîte d'envoi (ADR 0024).
 * Les tâches déposées avant la boîte d'envoi portent encore l'e-mail complet (MailMessage) : le worker lit les deux.
 */
export type MailJobData = { outboxId: string } | MailMessage;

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
 * File BullMQ sur Redis, adossée à la boîte d'envoi (ADR 0024) : l'e-mail est d'abord écrit en base (contenu
 * chiffré), puis la tâche ne porte que son identifiant. Si Redis perd la tâche, ou s'il est injoignable au moment
 * du dépôt, le balayage de la boîte d'envoi la remet en file : l'e-mail part en retard, mais il part.
 */
export class BullMqMailQueue extends MailQueue {
  readonly queue: Queue<MailJobData>;
  private readonly logger = new Logger('BullMqMailQueue');

  constructor(
    connection: RedisOptions,
    private readonly outbox: MailOutbox,
  ) {
    super();
    this.queue = new Queue<MailJobData>(MAIL_QUEUE, {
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
    // Une erreur de base remonte à l'appelant : sans ligne, l'e-mail serait perdu en silence.
    const id = await this.outbox.create(message);
    try {
      await this.queue.add(message.category, { outboxId: id }, { jobId: id });
    } catch (error) {
      // Redis injoignable : la ligne est en base, le balayage la remettra en file.
      this.logger.warn(
        `E-mail ${id} gardé dans la boîte d'envoi, file indisponible : ${error instanceof Error ? error.message : 'erreur'}`,
      );
    }
  }

  /**
   * Remet en file des e-mails de la boîte d'envoi, avec `jobId = id` (un seul exemplaire par e-mail).
   * Une tâche encore présente (en attente, retardée ou en cours) est laissée telle quelle : l'e-mail est seulement
   * en retard, le remettre en file l'enverrait deux fois. Une tâche en échec gardée dans Redis est retirée d'abord.
   */
  async requeue(ids: readonly string[]): Promise<number> {
    let added = 0;
    for (const id of ids) {
      const existing = await this.queue.getJob(id);
      if (existing) {
        const state = await existing.getState();
        if (state !== 'failed' && state !== 'completed') continue;
        await existing.remove();
      }
      await this.queue.add('outbox-retry', { outboxId: id }, { jobId: id });
      added += 1;
    }
    return added;
  }

  close(): Promise<void> {
    return this.queue.close();
  }
}
