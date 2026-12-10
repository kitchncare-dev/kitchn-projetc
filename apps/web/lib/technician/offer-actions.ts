"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, errorCode, failureOf, idempotency } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";
import type { Assignment } from "@/lib/technician/offers";

// Accepter ou décliner une proposition (T11, F14) : actions confirmées en ligne (ADR 0013), elles préviennent le
// client et engagent les frais de déplacement. Le premier qui accepte obtient la demande : l'API tranche.
// L'acceptation porte une clé Idempotency-Key, la même à chaque nouvel essai.

export type RespondResult =
  | { ok: true; assignmentId: string | null }
  | (ActionFailure & { taken?: boolean });

/** Mission créée pour cette demande (l'acceptation ne renvoie pas son identifiant). */
async function assignmentFor(accessToken: string, serviceRequestId: string): Promise<string | null> {
  const response = await apiFetch("/v1/me/assignments?limit=100", { accessToken });
  if (!response.ok) return null;
  const { items } = (await response.json()) as { items: Assignment[] };
  return items.find((item) => item.service_request.id === serviceRequestId)?.id ?? null;
}

async function respond(offerId: string, action: "accept" | "decline", key?: string): Promise<RespondResult> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(`/v1/offers/${encodeURIComponent(offerId)}/${action}`, {
      method: "POST",
      accessToken,
      headers: idempotency(key),
    });
    if (!response.ok) {
      const taken = response.status === 409 && (await errorCode(response)) === "offer_not_available";
      return { ...(await failureOf(response)), taken };
    }
    if (action === "decline") return { ok: true, assignmentId: null };
    const offer = (await response.json()) as { service_request_id: string; assignment_id?: string | null };
    // L'API renvoie la mission née de l'acceptation ; sinon (ancienne version de l'API), recherche dans les missions
    return {
      ok: true,
      assignmentId: offer.assignment_id ?? (await assignmentFor(accessToken, offer.service_request_id)),
    };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

export async function acceptOffer(offerId: string, key: string) {
  return respond(offerId, "accept", key);
}

export async function declineOffer(offerId: string) {
  return respond(offerId, "decline");
}
