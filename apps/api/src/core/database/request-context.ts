import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import { Injectable, type NestMiddleware } from '@nestjs/common';
import type { Request, Response } from 'express';

/** Contexte d'une requête HTTP, lu par la couche base de données (Row-Level Security, ADR 0007) et par l'audit. */
export interface RequestContext {
  /** Utilisateur authentifié, posé par la garde d'authentification ; absent pour une route publique. */
  userId?: string;
  /**
   * Traitement système explicite (ADR 0011, 0012) : « dispatch » ouvre les politiques RLS de la diffusion des
   * demandes (lecture et écriture entre l'organisation cliente et les techniciens) ; « quotes » celles des délais
   * des devis (passage périodique, sans utilisateur) ; « interventions » celles de la clôture d'une demande par le
   * technicien (F16 : statut de la demande, fin de l'affectation, entrée vérifiée de l'historique de l'équipement).
   * « messages » : les messages en attente arrivés à échéance (F22, worker), pour les faire partir.
   * Jamais posé depuis une donnée reçue.
   */
  system?: SystemContext;
  /** Identifiant de corrélation de la requête (en-tête X-Request-Id), repris dans le journal d'audit. */
  requestId?: string;
}

/** Traitements système connus des politiques RLS (fonction app.current_system()). */
export type SystemContext =
  'dispatch' | 'quotes' | 'interventions' | 'messages';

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

/** Traitement système en cours, ou chaîne vide. */
export function currentRlsSystem(): string {
  return requestContext.getStore()?.system ?? '';
}

/** Exécute fn dans le contexte système « dispatch » (en gardant l'utilisateur éventuel). Attendre dans fn. */
export function asDispatchSystem<T>(fn: () => Promise<T>): Promise<T> {
  const parent = requestContext.getStore() ?? {};
  return requestContext.run({ ...parent, system: 'dispatch' }, fn);
}

/** Exécute fn dans le contexte système « quotes » (délais des devis, ADR 0012). Attendre dans fn. */
export function asQuotesSystem<T>(fn: () => Promise<T>): Promise<T> {
  const parent = requestContext.getStore() ?? {};
  return requestContext.run({ ...parent, system: 'quotes' }, fn);
}

/** Exécute fn dans le contexte système « messages » (messages en attente à échéance, F22). Attendre dans fn. */
export function asMessagesSystem<T>(fn: () => Promise<T>): Promise<T> {
  const parent = requestContext.getStore() ?? {};
  return requestContext.run({ ...parent, system: 'messages' }, fn);
}

/** Exécute fn dans le contexte système « interventions » (clôture d'une demande, F16). Attendre dans fn. */
export function asInterventionsSystem<T>(fn: () => Promise<T>): Promise<T> {
  const parent = requestContext.getStore() ?? {};
  return requestContext.run({ ...parent, system: 'interventions' }, fn);
}
