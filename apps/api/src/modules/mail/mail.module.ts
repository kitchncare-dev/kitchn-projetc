import { Module, type OnApplicationShutdown } from '@nestjs/common';
import { resolveRedisOptions } from '../../core/queue/redis-config.js';
import { resolveMailConfig, type MailConfig } from './mail-config.js';
import { MailOutbox } from './mail-outbox.js';
import { MailOutboxSweeper } from './mail-outbox.sweeper.js';
import { BullMqMailQueue, InlineMailQueue, MailQueue } from './mail-queue.js';
import { OutboxCipher, resolveMailOutboxKey } from './outbox-crypto.js';
import { DisabledMailer } from './disabled-mailer.js';
import { Mailer } from './mailer.js';
import { MemoryMailer } from './memory-mailer.js';
import { SendGridMailer } from './sendgrid-mailer.js';

/** Configuration des e-mails, injectable (lien vers le front, expéditeur). */
export class MailSettings {
  constructor(readonly config: MailConfig) {}

  /** Lien absolu vers une page du front (path commence par « / »). */
  link(path: string, query: Record<string, string> = {}): string {
    const url = new URL(path, `${this.config.webAppUrl}/`);
    for (const [key, value] of Object.entries(query))
      url.searchParams.set(key, value);
    return url.toString();
  }
}

/**
 * E-mails transactionnels (ADR 0010). L'API dépose les e-mails dans la file (MailQueue), adossée à la boîte
 * d'envoi en base (ADR 0024) ; seul le worker (WorkerModule) les envoie par SendGrid. Sans Redis (local, test, CI) :
 * envoi sur place, en mémoire, sans boîte d'envoi.
 */
@Module({
  providers: [
    {
      provide: MailSettings,
      useFactory: () => new MailSettings(resolveMailConfig()),
    },
    {
      provide: Mailer,
      inject: [MailSettings],
      useFactory: (settings: MailSettings): Mailer =>
        settings.config.sendgridApiKey
          ? new SendGridMailer(
              settings.config.sendgridApiKey,
              settings.config.from,
            )
          : settings.config.onCloudRun
            ? new DisabledMailer()
            : new MemoryMailer(),
    },
    {
      provide: OutboxCipher,
      useFactory: () => new OutboxCipher(resolveMailOutboxKey()),
    },
    MailOutbox,
    {
      provide: MailQueue,
      inject: [Mailer, MailOutbox],
      useFactory: (mailer: Mailer, outbox: MailOutbox): MailQueue => {
        const redis = resolveRedisOptions();
        return redis
          ? new BullMqMailQueue(redis, outbox)
          : new InlineMailQueue(mailer);
      },
    },
    MailOutboxSweeper,
  ],
  exports: [MailSettings, Mailer, MailQueue, MailOutbox, MailOutboxSweeper],
})
export class MailModule implements OnApplicationShutdown {
  constructor(private readonly queue: MailQueue) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.queue instanceof BullMqMailQueue) await this.queue.close();
  }
}
