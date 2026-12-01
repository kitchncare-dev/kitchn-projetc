import { Injectable } from '@nestjs/common';
import argon2 from 'argon2';

/** Hachage des mots de passe en Argon2id (ADR 0004). Le mot de passe en clair n'est jamais conservé ni journalisé. */
@Injectable()
export class PasswordService {
  /** Hachage factice : vérifié quand l'e-mail est inconnu, pour que la durée de réponse ne le révèle pas. */
  private dummyHash?: Promise<string>;

  hash(password: string): Promise<string> {
    return argon2.hash(password, { type: argon2.argon2id });
  }

  async verify(hash: string | null, password: string): Promise<boolean> {
    if (hash === null) {
      this.dummyHash ??= this.hash('mot-de-passe-factice-pour-temps-constant');
      await argon2.verify(await this.dummyHash, password);
      return false;
    }
    return argon2.verify(hash, password);
  }
}
