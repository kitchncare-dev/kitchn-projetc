import { AsyncLocalStorage } from 'node:async_hooks';
import { Injectable, type NestMiddleware } from '@nestjs/common';

/** Contexte d'une requête HTTP, lu par la couche base de données (Row-Level Security, ADR 0007). */
export interface RequestContext {
  /** Utilisateur authentifié, posé par la garde d'authentification ; absent pour une route publique. */
  userId?: string;
}

export const requestContext = new AsyncLocalStorage<RequestContext>();

/** Ouvre un contexte vide pour chaque requête (avant les gardes). */
@Injectable()
export class RequestContextMiddleware implements NestMiddleware {
  use(_req: unknown, _res: unknown, next: () => void): void {
    requestContext.run({}, next);
  }
}

/** Utilisateur de la requête en cours, ou chaîne vide (aucun accès aux tables protégées par RLS). */
export function currentRlsUserId(): string {
  return requestContext.getStore()?.userId ?? '';
}
