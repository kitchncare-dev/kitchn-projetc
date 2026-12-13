"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Signalement d'un avis (F23) : confirmé en ligne (ADR 0013), il prévient l'administration. L'API refuse un
// second signalement (409) ; son message est affiché tel quel.

export async function reportReview(assignmentId: string, reason: string): Promise<{ ok: true } | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const trimmed = reason.trim();
    const response = await apiFetch(`/v1/assignments/${encodeURIComponent(assignmentId)}/review/report`, {
      method: "POST",
      accessToken,
      body: JSON.stringify(trimmed ? { reason: trimmed } : {}),
    });
    if (!response.ok) return failureOf(response);
    return { ok: true };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}
