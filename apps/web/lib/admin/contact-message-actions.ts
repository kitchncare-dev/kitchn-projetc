"use server";

import { adminFailureOf } from "@/lib/admin/action-failure";
import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Suivi d'un message de contact : en ligne seulement ; l'API vérifie `admin:contact.manage`.

export async function setContactMessageHandled(messageId: string, handled: boolean): Promise<{ ok: true } | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(
      `/v1/admin/contact-messages/${encodeURIComponent(messageId)}/${handled ? "handle" : "reopen"}`,
      { method: "POST", accessToken },
    );
    return response.ok ? { ok: true } : adminFailureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}
