"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";
import type { OnlineStatus } from "@/lib/technician/coverage";

// Interrupteur « En ligne / Hors ligne » (F14) : action à confirmer en ligne (ADR 0013), elle dépend du moment
// présent (recevoir ou non les notifications des nouvelles propositions). Jamais mise en file.
// Hors horaires, un passage en ligne dure 30 min ; l'activité dans l'application le prolonge (heartbeatPresence).

export async function setOnlineStatus(
  online: boolean,
): Promise<({ ok: true } & OnlineStatus) | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch("/v1/me/technician-profile/online-status", {
      method: "PUT",
      accessToken,
      body: JSON.stringify({ online }),
    });
    if (!response.ok) return failureOf(response);
    return { ok: true, ...((await response.json()) as OnlineStatus) };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

/** Activité dans l'application : prolonge de 30 min un passage en ligne hors horaires encore valable. */
export async function heartbeatPresence(): Promise<({ ok: true } & OnlineStatus) | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch("/v1/me/technician-profile/presence", { method: "POST", accessToken });
    if (!response.ok) return failureOf(response);
    return { ok: true, ...((await response.json()) as OnlineStatus) };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}
