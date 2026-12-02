import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { Request, Response } from 'express';

/** Contexte d'une requête HTTP, lu par la couche base de données (Row-Level Security, ADR 0007) et par l'audit. */
export interface RequestContext {
  /** Utilisateur authentifié, posé par la garde d'authentification ; absent pour une route publique. */
  userId?: string;
  /** Identifiant de corrélation de la requête (en-tête X-Request-Id), repris dans le journal d'audit. */
  requestId?: string;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

export const REQUEST_ID_HEADER = 'x-request-id';
const REQUEST_ID_PATTERN = /^[A-Za-z0-9._:-]{1,100}$/;

/** Reprend l'identifiant reçu s'il est sûr (caractères simples, 100 au plus), sinon en génère un. */
export function resolveRequestId(received: unknown): string {
  return typeof received === 'string' && REQUEST_ID_PATTERN.test(received)
    ? received
    : randomUUID();
}

/** Ouvre le contexte de chaque requête (avant les gardes) et renvoie son identifiant dans X-Request-Id. */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(req: Request, res: Response, next: () => void): void {
    const requestId = resolveRequestId(req.headers[REQUEST_ID_HEADER]);
    res.setHeader(REQUEST_ID_HEADER, requestId);
    requestContext.run({ requestId }, next);
  }
}

/** Utilisateur de la requête en cours, ou chaîne vide (aucun accès aux tables protégées par RLS). */
export function currentRlsUserId(): string {
  return requestContext.getStore()?.userId ?? '';
}
