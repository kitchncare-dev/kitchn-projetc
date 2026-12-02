import { Injectable, Logger } from '@nestjs/common';

export interface PasswordResetRecipient {
  id: string;
  email: string;
  firstName: string;
}

/**
 * Envoi du lien de réinitialisation du mot de passe. Contrat stable : le module d'e-mail (fournisseur à choisir
 * par ADR) fournira l'implémentation réelle en remplaçant ce fournisseur dans AuthModule.
 * Le jeton est un secret : il ne doit apparaître que dans l'e-mail, jamais dans un journal.
 */
export abstract class PasswordResetNotifier {
  abstract send(
    recipient: PasswordResetRecipient,
    token: string,
    expiresAt: Date,
  ): Promise<void>;
}

/** Implémentation par défaut tant qu'aucun fournisseur d'e-mail n'est configuré : rien n'est envoyé. */
@Injectable()
export class UnconfiguredPasswordResetNotifier extends PasswordResetNotifier {
  private readonly logger = new Logger('PasswordReset');

  send(recipient: PasswordResetRecipient): Promise<void> {
    this.logger.warn(
      `Envoi d'e-mail non configuré : lien de réinitialisation non envoyé (utilisateur ${recipient.id}).`,
    );
    return Promise.resolve();
  }
}
