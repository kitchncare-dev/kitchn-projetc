import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '../../generated/prisma/client.js';
import { PrismaService } from '../database/prisma.service.js';
import { ApiException } from '../errors/api-exceptions.js';
import {
  IDEMPOTENCY_LOCK_SECONDS,
  IDEMPOTENCY_TTL_DAYS,
} from './idempotency.js';

export interface IdempotentRequest {
  userId: string;
  key: string;
  method: string;
  path: string;
  hash: string;
}

/** Résultat de la prise d'une clé : exécuter la requête, ou rejouer la réponse enregistrée. */
export type IdempotencyClaim =
  | { kind: 'execute'; id: string }
  | { kind: 'replay'; status: number; body: unknown };

/**
 * Clés d'idempotence (table idempotency_keys, RLS : l'utilisateur ne voit que ses clés).
 * Aucune suppression (ADR 0006) : une clé expirée, ou libérée après un échec, est réécrite par la tentative suivante.
 */
@Injectable()
export class IdempotencyService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Prend la clé pour cette requête, en une instruction (deux requêtes simultanées ne peuvent pas la prendre toutes
   * les deux) : nouvelle clé, clé expirée, ou clé libre (échec précédent sans effet, ou verrou dépassé). Une clé libérée
   * après un échec peut donc resservir avec une requête corrigée.
   * Sinon : réponse enregistrée rejouée, 409 si la même requête est en cours, 422 si la clé a servi à une autre.
   */
  async claim(request: IdempotentRequest): Promise<IdempotencyClaim> {
    const { userId, key, method, path, hash } = request;
    const taken = await this.prisma.client.$queryRaw<{ id: string }[]>`
      INSERT INTO app.idempotency_keys AS k
        (user_id, key, method, path, request_hash, locked_until, expires_at)
      VALUES (
        ${userId}::uuid, ${key}, ${method}, ${path}, ${hash},
        now() + make_interval(secs => ${IDEMPOTENCY_LOCK_SECONDS}::int),
        now() + make_interval(days => ${IDEMPOTENCY_TTL_DAYS}::int)
      )
      ON CONFLICT (user_id, key) DO UPDATE SET
        method = EXCLUDED.method,
        path = EXCLUDED.path,
        request_hash = EXCLUDED.request_hash,
        response_status = NULL,
        response_body = NULL,
        locked_until = EXCLUDED.locked_until,
        created_at = now(),
        expires_at = EXCLUDED.expires_at
      WHERE k.expires_at <= now()
        OR (k.response_status IS NULL AND k.locked_until <= now())
      RETURNING k.id`;
    if (taken.length > 0) return { kind: 'execute', id: taken[0].id };

    const existing = await this.prisma.client.idempotencyKey.findUnique({
      where: { userId_key: { userId, key } },
    });
    if (
      !existing ||
      existing.requestHash !== hash ||
      existing.method !== method ||
      existing.path !== path
    ) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Cette clé Idempotency-Key a déjà servi pour une autre requête. Envoyez une nouvelle clé.',
        'idempotency_key_reused',
      );
    }
    if (existing.responseStatus === null) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'La même requête est déjà en cours de traitement. Réessayez dans quelques instants.',
        'idempotency_in_progress',
      );
    }
    return {
      kind: 'replay',
      status: existing.responseStatus,
      body: existing.responseBody,
    };
  }

  /** Enregistre la réponse réussie (JSON tel qu'envoyé au client) et libère le verrou. */
  async complete(id: string, status: number, body: unknown): Promise<void> {
    const json: unknown =
      body === undefined ? null : JSON.parse(JSON.stringify(body));
    await this.prisma.client.idempotencyKey.update({
      where: { id },
      data: {
        responseStatus: status,
        responseBody:
          json === null ? Prisma.DbNull : (json as Prisma.InputJsonValue),
        lockedUntil: new Date(),
      },
    });
  }

  /** Libère la clé après un échec : une nouvelle tentative avec la même clé refait la requête (erreurs non rejouées). */
  async release(id: string): Promise<void> {
    await this.prisma.client.idempotencyKey.updateMany({
      where: { id, responseStatus: null },
      data: { lockedUntil: new Date() },
    });
  }
}
