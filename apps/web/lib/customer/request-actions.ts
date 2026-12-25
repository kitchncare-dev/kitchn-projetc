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

/** Relance d'une demande sans technicien : nouvelle recherche, frais recalculés (même clé à chaque nouvel essai). */
export async function relaunchRequest(requestId: string, key: string) {
  return post(`${request(requestId)}/relaunch`, undefined, key);
}

/** Suppression d'un brouillon ou d'une demande sans technicien : retirée des listes (rien n'est prévenu). */
export async function deleteRequest(requestId: string): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(request(requestId), { method: "DELETE", accessToken });
    return response.ok ? { ok: true } : failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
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

/** Créneau proposé au technicien (remplace le précédent) : il l'accepte ou en propose d'autres. */
export async function proposeQuoteSlot(quoteId: string, slot: { starts_at: string; ends_at: string }) {
  return post(`${quote(quoteId)}/propose-slot`, slot);
}

export async function refuseQuote(quoteId: string, reason: string) {
  return post(`${quote(quoteId)}/refuse`, reasonOf(reason));
}

/** Nouveau code de démarrage de la demande (l'ancien ne sert plus, un code bloqué est débloqué). */
export async function renewStartCode(requestId: string) {
  return post(`${request(requestId)}/start-code/renew`);
}

/** Avis sur l'intervention clôturée (F23) : deux notes de 1 à 5 et un commentaire facultatif ; une seule fois. */
export async function reviewRequest(
  requestId: string,
  review: { punctuality_rating: number; competence_rating: number; comment: string },
  key: string,
) {
  const comment = review.comment.trim();
  return post(
    `${request(requestId)}/review`,
    {
      punctuality_rating: review.punctuality_rating,
      competence_rating: review.competence_rating,
      ...(comment ? { comment } : {}),
    },
    key,
  );
}
