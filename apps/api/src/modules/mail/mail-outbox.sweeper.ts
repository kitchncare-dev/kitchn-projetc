import { Injectable, Logger } from '@nestjs/common';
import { MailOutbox } from './mail-outbox.js';
import { BullMqMailQueue, MailQueue } from './mail-queue.js';

/**
 * Balayage de la boîte d'envoi (ADR 0024), lancé par le worker (file « maintenance ») :
 * remet en file les e-mails que Redis a perdus, puis efface les e-mails terminés depuis 7 jours.
 */
@Injectable()
export class MailOutboxSweeper {
  private readonly logger = new Logger(MailOutboxSweeper.name);

  constructor(
    private readonly outbox: MailOutbox,
    private readonly queue: MailQueue,
  ) {}

  /** Nombre d'e-mails remis en file. Sans Redis (envoi sur place), rien à faire. */
  async sweep(now = new Date()): Promise<number> {
    if (!(this.queue instanceof BullMqMailQueue)) return 0;
    const ids = await this.outbox.claimStale(now);
    if (ids.length === 0) return 0;
    const added = await this.queue.requeue(ids);
    if (added > 0) this.logger.warn(`mail_outbox_requeued count=${added}`);
    return added;
  }

  purge(): Promise<number> {
    return this.outbox.purge();
  }
}
