import { createHash } from 'node:crypto';
import { HttpStatus } from '@nestjs/common';
import { ApiException } from '../errors/api-exceptions.js';

/** En-tête facultatif envoyé par le client (docs/architecture/api.md). */
export const IDEMPOTENCY_KEY_HEADER = 'idempotency-key';
/** En-tête de réponse posé quand la réponse est rejouée depuis l'enregistrement. */
export const IDEMPOTENT_REPLAYED_HEADER = 'idempotent-replayed';

/**
 * Durée de vie d'une clé : 8 jours. Elle doit dépasser celle de la file de mutations du front (ADR 0013 : cache et file
 * effacés après 7 jours sans visite) ; sinon une mutation rejouée tard trouverait une clé expirée et referait l'effet.
 */
export const IDEMPOTENCY_TTL_DAYS = 8;
/**
 * Verrou d'une requête en cours : 2 minutes. Une seconde tentative pendant ce délai reçoit 409 ; au-delà (instance
 * arrêtée entre l'effet et l'enregistrement de la réponse), elle reprend la clé et refait l'opération.
 */
export const IDEMPOTENCY_LOCK_SECONDS = 120;

const KEY_PATTERN = /^[A-Za-z0-9._:-]{1,255}$/;

/** Valide la clé reçue (1 à 255 caractères simples, par exemple un UUID) ; 422 sinon. */
export function parseIdempotencyKey(received: unknown): string {
  if (typeof received !== 'string' || !KEY_PATTERN.test(received)) {
    throw new ApiException(
      HttpStatus.UNPROCESSABLE_ENTITY,
      'En-tête Idempotency-Key invalide : 1 à 255 caractères parmi lettres, chiffres, « . », « _ », « : » et « - ».',
      'invalid_idempotency_key',
    );
  }
  return received;
}

/** Fichier reçu (multipart), réduit à ce qui l'identifie. */
export interface FingerprintFile {
  buffer: Buffer;
  originalname: string;
  size: number;
}

export interface FingerprintInput {
  method: string;
  path: string;
  query: unknown;
  body: unknown;
  file?: FingerprintFile;
}

/** Valeur JSON à clés triées : deux corps égaux au sens JSON ont la même empreinte, quel que soit l'ordre des clés. */
function canonical(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object' && !Buffer.isBuffer(value)) {
    const sorted: Record<string, unknown> = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = canonical((value as Record<string, unknown>)[key]);
    }
    return sorted;
  }
  return value;
}

/** Empreinte SHA-256 de la requête : méthode, chemin, paramètres, corps et, s'il y en a un, contenu du fichier. */
export function requestFingerprint(input: FingerprintInput): string {
  const file = input.file
    ? {
        sha256: createHash('sha256').update(input.file.buffer).digest('hex'),
        size: input.file.size,
        name: input.file.originalname,
      }
    : null;
  const payload = JSON.stringify(
    canonical({
      method: input.method.toUpperCase(),
      path: input.path,
      query: input.query ?? {},
      body: input.body ?? null,
      file,
    }),
  );
  return createHash('sha256').update(payload).digest('hex');
}
