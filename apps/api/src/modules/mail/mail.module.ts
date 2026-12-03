import { Module, type OnApplicationShutdown } from '@nestjs/common';
import { resolveRedisOptions } from '../../core/queue/redis-config.js';
import { resolveMailConfig, type MailConfig } from './mail-config.js';
import { BullMqMailQueue, InlineMailQueue, MailQueue } from './mail-queue.js';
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
 * E-mails transactionnels (ADR 0010). L'API dépose les e-mails dans la file (MailQueue) ; seul le worker
 * (WorkerModule) les envoie par SendGrid. Sans Redis (local, test, CI) : envoi sur place, en mémoire.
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
      provide: MailQueue,
      inject: [Mailer],
      useFactory: (mailer: Mailer): MailQueue => {
        const redis = resolveRedisOptions();
        return redis ? new BullMqMailQueue(redis) : new InlineMailQueue(mailer);
      },
    },
  ],
  exports: [MailSettings, Mailer, MailQueue],
})
export class MailModule implements OnApplicationShutdown {
  constructor(private readonly queue: MailQueue) {}

  async onApplicationShutdown(): Promise<void> {
    if (this.queue instanceof BullMqMailQueue) await this.queue.close();
  }
}
