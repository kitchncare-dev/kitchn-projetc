/** E-mail transactionnel prêt à envoyer (texte et HTML). */
export interface MailMessage {
  to: string;
  subject: string;
  text: string;
  html: string;
  /** Catégorie pour le suivi chez le fournisseur (password_reset, email_verification, notification…) */
  category: string;
}

/** L'envoi a échoué mais peut être retenté (fournisseur indisponible, quota). */
export class MailDeliveryError extends Error {
  constructor(
    reason: string,
    readonly retryable: boolean,
  ) {
    super(`Envoi de l’e-mail impossible : ${reason}`);
    this.name = 'MailDeliveryError';
  }
}

/** Envoi d'un e-mail (ADR 0010) : SendGrid sur Cloud Run, mémoire en local et en test. */
export abstract class Mailer {
  abstract send(message: MailMessage): Promise<void>;
}
