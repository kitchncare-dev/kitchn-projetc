import { Logger } from '@nestjs/common';
import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';
import type { MailMessage } from './mailer.js';

const VERSION = 'v1';
const MIN_KEY_LENGTH = 32;

/**
 * Clé de chiffrement de la boîte d'envoi (variable MAIL_OUTBOX_KEY, secret « mail-outbox-key » de Secret Manager,
 * lue par l'API qui écrit et par le worker qui envoie). Obligatoire sur Cloud Run (ENV = dev ou prod).
 * En local, en test et en CI : clé aléatoire propre au processus (un worker local séparé ne pourrait pas lire les
 * e-mails de l'API : poser alors la même MAIL_OUTBOX_KEY aux deux).
 * Changer la clé rend illisibles les e-mails encore en attente : ils passent en échec, sans être envoyés.
 */
export function resolveMailOutboxKey(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const key = env.MAIL_OUTBOX_KEY;
  if (key) {
    if (key.length < MIN_KEY_LENGTH)
      throw new Error(
        `MAIL_OUTBOX_KEY doit contenir au moins ${MIN_KEY_LENGTH} caractères.`,
      );
    return key;
  }
  if (env.ENV === 'dev' || env.ENV === 'prod')
    throw new Error(
      'MAIL_OUTBOX_KEY est obligatoire sur Cloud Run (Secret Manager → variable MAIL_OUTBOX_KEY, ADR 0024).',
    );
  new Logger('MailOutbox').warn(
    'MAIL_OUTBOX_KEY absente : clé temporaire générée (local, test ou CI uniquement).',
  );
  return randomBytes(48).toString('base64url');
}

/**
 * Chiffrement du contenu d'un e-mail en attente (AES-256-GCM). L'identifiant de la ligne est lié au chiffré
 * (données authentifiées) : un contenu recopié sur une autre ligne ne se déchiffre pas.
 */
export class OutboxCipher {
  private readonly key: Buffer;

  constructor(rawKey: string) {
    this.key = createHash('sha256').update(rawKey, 'utf8').digest();
  }

  encrypt(message: MailMessage, id: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(id));
    const data = Buffer.concat([
      cipher.update(JSON.stringify(message), 'utf8'),
      cipher.final(),
    ]);
    return [
      VERSION,
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      data.toString('base64url'),
    ].join('.');
  }

  decrypt(payload: string, id: string): MailMessage {
    const [version, iv, tag, data] = payload.split('.');
    if (version !== VERSION || !iv || !tag || !data)
      throw new Error('Contenu de la boîte d’envoi illisible');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      Buffer.from(iv, 'base64url'),
    );
    decipher.setAAD(Buffer.from(id));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    const json = Buffer.concat([
      decipher.update(Buffer.from(data, 'base64url')),
      decipher.final(),
    ]).toString('utf8');
    return JSON.parse(json) as MailMessage;
  }
}
