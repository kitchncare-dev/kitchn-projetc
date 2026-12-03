import { Logger } from '@nestjs/common';
import { Mailer, type MailMessage } from './mailer.js';

/**
 * Envoi désactivé (Cloud Run sans SENDGRID_API_KEY : domaine d'expédition pas encore disponible, ADR 0010).
 * L'e-mail est abandonné et signalé dans les journaux, sans destinataire ni contenu (un e-mail peut porter un
 * jeton). Les notifications internes restent créées.
 */
export class DisabledMailer extends Mailer {
  private readonly logger = new Logger('DisabledMailer');

  send(message: MailMessage): Promise<void> {
    this.logger.warn(
      `Envoi d'e-mails désactivé : e-mail « ${message.category} » non envoyé.`,
    );
    return Promise.resolve();
  }
}
