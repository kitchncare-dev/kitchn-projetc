import { createHash, randomBytes } from 'node:crypto';

/** Préfixe des jetons de synchronisation : reconnaissable dans un outil d'intégration ou un scanner de secrets. */
export const SYNC_TOKEN_PREFIX = 'kitchn_sp_';

/** Nouveau jeton (256 bits aléatoires) : montré une seule fois, seule son empreinte est conservée. */
export function generateSyncToken(): {
  token: string;
  hash: string;
  hint: string;
} {
  const token = `${SYNC_TOKEN_PREFIX}${randomBytes(32).toString('base64url')}`;
  return { token, hash: hashSyncToken(token), hint: token.slice(-4) };
}

export function hashSyncToken(token: string): string {
  return createHash('sha256').update(token, 'utf8').digest('hex');
}
