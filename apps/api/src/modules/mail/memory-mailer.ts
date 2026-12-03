import { Logger } from '@nestjs/common';
import { Mailer, type MailMessage } from './mailer.js';

/** Envoi en mémoire (local, test, CI) : les e-mails sont gardés pour les tests, jamais envoyés. */
export class MemoryMailer extends Mailer {
  private readonly logger = new Logger('MemoryMailer');
  readonly sent: MailMessage[] = [];

  send(message: MailMessage): Promise<void> {
    this.sent.push(message);
    // Ni destinataire ni contenu dans les journaux (le contenu peut porter un jeton)
    this.logger.log(
      `E-mail « ${message.category} » gardé en mémoire (non envoyé).`,
    );
    return Promise.resolve();
  }

  /** Derniers e-mails reçus par une adresse (tests). */
  to(email: string): MailMessage[] {
    return this.sent.filter(
      (message) => message.to.toLowerCase() === email.toLowerCase(),
    );
  }
}
