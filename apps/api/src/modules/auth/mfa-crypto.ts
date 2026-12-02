import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from 'node:crypto';

const VERSION = 'v1';

/**
 * Chiffrement du secret TOTP en base (AES-256-GCM). La clé vient de MFA_ENCRYPTION_KEY (Secret Manager) ;
 * l'identifiant du compte est lié au chiffré (données authentifiées) : un secret recopié sur un autre compte
 * ne se déchiffre pas.
 */
export class MfaCipher {
  private readonly key: Buffer;

  constructor(rawKey: string) {
    this.key = createHash('sha256').update(rawKey, 'utf8').digest();
  }

  encrypt(secret: Buffer, userId: string): string {
    const iv = randomBytes(12);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    cipher.setAAD(Buffer.from(userId));
    const data = Buffer.concat([cipher.update(secret), cipher.final()]);
    return [
      VERSION,
      iv.toString('base64url'),
      cipher.getAuthTag().toString('base64url'),
      data.toString('base64url'),
    ].join('.');
  }

  decrypt(payload: string, userId: string): Buffer {
    const [version, iv, tag, data] = payload.split('.');
    if (version !== VERSION || !iv || !tag || !data)
      throw new Error('Secret MFA illisible');
    const decipher = createDecipheriv(
      'aes-256-gcm',
      this.key,
      Buffer.from(iv, 'base64url'),
    );
    decipher.setAAD(Buffer.from(userId));
    decipher.setAuthTag(Buffer.from(tag, 'base64url'));
    return Buffer.concat([
      decipher.update(Buffer.from(data, 'base64url')),
      decipher.final(),
    ]);
  }
}
