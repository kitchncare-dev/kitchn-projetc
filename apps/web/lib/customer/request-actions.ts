"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf, idempotency } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Décisions du restaurateur sur une demande et son devis (R03, F13, F14, F15). Toutes confirmées en ligne
// (ADR 0013) : elles préviennent le technicien ou engagent un prix. L'API contrôle droits, statuts et délais ;
// ses messages sont affichés tels quels. L'envoi d'un brouillon et l'ajout d'une photo réutilisent les actions
// de R02 (new-request-actions.ts).

type Result = { ok: true } | ActionFailure;

async function post(path: string, body?: unknown, key?: string): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, {
      method: "POST",
      accessToken,
      headers: idempotency(key),
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return response.ok ? { ok: true } : failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const request = (id: string) => `/v1/service-requests/${encodeURIComponent(id)}`;
const quote = (id: string) => `/v1/quotes/${encodeURIComponent(id)}`;
const reasonOf = (reason: string) => (reason.trim() ? { reason: reason.trim() } : {});

export async function cancelRequest(requestId: string, reason: string) {
  return post(`${request(requestId)}/cancel`, reasonOf(reason));
}

export async function acceptPriceIncrease(requestId: string) {
  return post(`${request(requestId)}/price-increase/accept`);
}

export async function declinePriceIncrease(requestId: string) {
  return post(`${request(requestId)}/price-increase/decline`);
}

/** Réparation immédiate : la même clé à chaque nouvel essai (jamais deux acceptations). */
export async function acceptQuote(quoteId: string, key: string) {
  return post(`${quote(quoteId)}/accept`, undefined, key);
}

export async function scheduleQuote(quoteId: string) {
  return post(`${quote(quoteId)}/schedule`);
}

export async function chooseQuoteSlot(quoteId: string, slotId: string) {
  return post(`${quote(quoteId)}/choose-slot`, { slot_id: slotId });
}

export async function refuseQuote(quoteId: string, reason: string) {
  return post(`${quote(quoteId)}/refuse`, reasonOf(reason));
}

export async function reopenQuote(quoteId: string) {
  return post(`${quote(quoteId)}/reopen`);
}

/** Intervention planifiée : nouveau code de démarrage (l'ancien ne sert plus, un code bloqué est débloqué). */
export async function renewStartCode(quoteId: string) {
  return post(`${quote(quoteId)}/renew-start-code`);
}
