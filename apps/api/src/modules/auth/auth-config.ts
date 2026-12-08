import { Logger } from '@nestjs/common';
import { randomBytes } from 'node:crypto';

/** Durées de session (ADR 0004). */
export const ACCESS_TOKEN_TTL_SECONDS = 10 * 60;
export const SESSION_IDLE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const SESSION_ABSOLUTE_TTL_MS = 30 * 24 * 60 * 60 * 1000;
/**
 * Délai pendant lequel un refresh token qui vient d'être remplacé est encore accepté : deux requêtes parties
 * en même temps (deux onglets, une page et une action, deux instances du front) présentent le même jeton.
 * Au-delà, sa réutilisation signale un vol probable et ferme toute la session.
 */
export const REFRESH_REUSE_GRACE_MS = 30 * 1000;

const MIN_SECRET_LENGTH = 32;

/**
 * Clé de signature des access tokens (variable JWT_SECRET, issue de Secret Manager sur Cloud Run).
 * Obligatoire sur Cloud Run (ENV = dev ou prod) : l'API refuse de démarrer sans elle.
 * En local, en test et en CI, une clé aléatoire propre au processus est générée (jetons invalides au redémarrage).
 */
export function resolveJwtSecret(env: NodeJS.ProcessEnv = process.env): string {
  const secret = env.JWT_SECRET;
  if (secret) {
    if (secret.length < MIN_SECRET_LENGTH) {
      throw new Error(
        `JWT_SECRET doit contenir au moins ${MIN_SECRET_LENGTH} caractères.`,
      );
    }
    return secret;
  }
  if (env.ENV === 'dev' || env.ENV === 'prod') {
    throw new Error(
      'JWT_SECRET est obligatoire sur Cloud Run (Secret Manager → variable JWT_SECRET).',
    );
  }
  new Logger('AuthConfig').warn(
    'JWT_SECRET absente : clé temporaire générée (local, test ou CI uniquement).',
  );
  return randomBytes(48).toString('base64url');
}

/** Nombre maximal de tentatives par adresse e-mail et par minute sur les routes sensibles. */
export function authRateLimit(env: NodeJS.ProcessEnv = process.env): number {
  const value = Number(env.AUTH_RATE_LIMIT ?? 10);
  return Number.isInteger(value) && value > 0 ? value : 10;
}

/**
 * Clé de chiffrement des secrets TOTP (variable MFA_ENCRYPTION_KEY, issue de Secret Manager sur Cloud Run).
 * Obligatoire sur Cloud Run (ENV = dev ou prod) : l'API refuse de démarrer sans elle.
 * En local, en test et en CI, une clé aléatoire propre au processus est générée (secrets MFA illisibles au redémarrage).
 * Changer cette clé rend illisibles les secrets déjà enregistrés : les administrateurs devront utiliser leur phrase de secours.
 */
export function resolveMfaEncryptionKey(
  env: NodeJS.ProcessEnv = process.env,
): string {
  const key = env.MFA_ENCRYPTION_KEY;
  if (key) {
    if (key.length < MIN_SECRET_LENGTH) {
      throw new Error(
        `MFA_ENCRYPTION_KEY doit contenir au moins ${MIN_SECRET_LENGTH} caractères.`,
      );
    }
    return key;
  }
  if (env.ENV === 'dev' || env.ENV === 'prod') {
    throw new Error(
      'MFA_ENCRYPTION_KEY est obligatoire sur Cloud Run (Secret Manager → variable MFA_ENCRYPTION_KEY).',
    );
  }
  new Logger('AuthConfig').warn(
    'MFA_ENCRYPTION_KEY absente : clé temporaire générée (local, test ou CI uniquement).',
  );
  return randomBytes(48).toString('base64url');
}
