"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";
import type { Assignment, QuoteLineKind } from "@/lib/technician/offers";

// Mission en cours (T13, F14, F15) : départ, positions, rapport rapide et devis. Toutes confirmées en ligne
// (ADR 0013) : elles préviennent le client, dépendent du moment présent (position) ou engagent un prix (devis).
// L'API décide de l'arrivée sur place, des délais et des montants ; ses messages sont affichés tels quels.

export type QuoteInput = {
  lines: { kind: QuoteLineKind; label: string; quantity: number; unit_price_cents: number; vat_rate_bp: number }[];
  slots: { starts_at: string; ends_at: string }[];
  immediate_available: boolean;
  note?: string;
};

async function post<T>(path: string, body?: unknown): Promise<({ ok: true; data: T }) | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, {
      method: "POST",
      accessToken,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!response.ok) return failureOf(response);
    return { ok: true, data: (await response.json()) as T };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const base = (id: string) => `/v1/assignments/${encodeURIComponent(id)}`;

type Fix = { latitude: number; longitude: number; accuracy_m?: number };

/** Départ : la position actuelle, si elle est partagée, sert à estimer l'heure d'arrivée (R24). */
export async function startTravel(assignmentId: string, position?: Fix) {
  return post<Assignment>(`${base(assignmentId)}/start-travel`, position ? { position } : {});
}

/** Réponse à « Êtes-vous toujours en route ? » (R24) : nouvelle heure d'arrivée prévue. */
export async function confirmOnTheWay(assignmentId: string, position?: Fix) {
  return post<Assignment>(`${base(assignmentId)}/confirm-on-the-way`, position ? { position } : {});
}

/** Désistement avant l'arrivée (R24) : la demande est relancée auprès des autres techniciens. */
export async function withdrawMission(assignmentId: string): Promise<{ ok: true; data: null } | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(`${base(assignmentId)}/withdraw`, { method: "POST", accessToken });
    if (!response.ok) return failureOf(response);
    return { ok: true, data: null };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

export async function sendPosition(
  assignmentId: string,
  position: { latitude: number; longitude: number; accuracy_m?: number },
) {
  return post<Assignment>(`${base(assignmentId)}/positions`, position);
}

/** Arrivée validée par le code à 4 chiffres du client, sans attendre les 10 minutes sur place. */
export async function arriveWithCode(assignmentId: string, code: string) {
  return post<Assignment>(`${base(assignmentId)}/arrival-code`, { code });
}

export async function submitDiagnosis(assignmentId: string, input: { cause_identified: boolean; findings: string }) {
  return post<unknown>(`${base(assignmentId)}/diagnosis`, input);
}

export async function submitQuote(assignmentId: string, input: QuoteInput, revise: boolean) {
  return post<unknown>(`${base(assignmentId)}/quote${revise ? "/revise" : ""}`, input);
}

/** Créneaux d'un devis à planifier envoyé sans créneau (le client a choisi de planifier). */
export async function proposeQuoteSlots(assignmentId: string, slots: QuoteInput["slots"]) {
  return post<unknown>(`${base(assignmentId)}/quote/slots`, { slots });
}

/** Créneau proposé par le client, accepté tel quel (409 s'il en a proposé un autre entre-temps). */
export async function acceptQuoteSlot(assignmentId: string, slot: { starts_at: string; ends_at: string }) {
  return post<unknown>(`${base(assignmentId)}/quote/accept-slot`, slot);
}
