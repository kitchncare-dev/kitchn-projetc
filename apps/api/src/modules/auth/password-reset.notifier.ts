import { Injectable } from '@nestjs/common';
import { MailQueue } from '../mail/mail-queue.js';
import { passwordResetEmail } from '../mail/mail-templates.js';
import { MailSettings } from '../mail/mail.module.js';

export interface PasswordResetRecipient {
  id: string;
  email: string;
  firstName: string;
}

/**
 * Envoi du lien de réinitialisation du mot de passe. Implémentation : MailPasswordResetNotifier (F12, SendGrid
 * par la file des e-mails, ADR 0010). Le jeton est un secret : il ne doit apparaître que dans l'e-mail, jamais
 * dans un journal.
 */
export abstract class PasswordResetNotifier {
  abstract send(
    recipient: PasswordResetRecipient,
    token: string,
    expiresAt: Date,
  ): Promise<void>;
}

/** Page du front qui reçoit le jeton et appelle /v1/auth/password-reset/confirm. */
export const PASSWORD_RESET_PATH = '/reset-password';

/** Envoi par e-mail (file des e-mails, ADR 0010). */
@Injectable()
export class MailPasswordResetNotifier extends PasswordResetNotifier {
  constructor(
    private readonly mailQueue: MailQueue,
    private readonly mailSettings: MailSettings,
  ) {
    super();
  }

  async send(
    recipient: PasswordResetRecipient,
    token: string,
    expiresAt: Date,
  ): Promise<void> {
    await this.mailQueue.enqueue(
      passwordResetEmail({
        to: recipient.email,
        firstName: recipient.firstName,
        url: this.mailSettings.link(PASSWORD_RESET_PATH, { token }),
        validMinutes: Math.max(
          1,
          Math.round((expiresAt.getTime() - Date.now()) / 60_000),
        ),
      }),
    );
  }
}
