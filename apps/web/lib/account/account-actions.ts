"use server";

import type { ProfileInput } from "@/lib/account/account";
import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { clearSessionCookies, getFreshAccessToken } from "@/lib/session/cookies";

// Mon compte (P12, F02) : profil, mot de passe, appareils. En ligne seulement (ADR 0013) : ces actions touchent
// la sécurité du compte. L'API vérifie tout ; ses messages sont affichés tels quels.

type Result = { ok: true } | ActionFailure;

async function send(path: string, method: string, body?: unknown): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, {
      method,
      accessToken,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return response.ok ? { ok: true } : failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

export async function updateProfile(input: ProfileInput) {
  return send("/v1/me", "PATCH", {
    first_name: input.first_name.trim(),
    last_name: input.last_name.trim(),
    phone: input.phone.trim() ? input.phone.trim() : null,
  });
}

/** Les autres appareils sont déconnectés par l'API ; celui-ci reste connecté. */
export async function changePassword(currentPassword: string, newPassword: string) {
  return send("/v1/me/password", "POST", { current_password: currentPassword, new_password: newPassword });
}

export async function revokeSession(sessionId: string) {
  return send(`/v1/auth/sessions/${encodeURIComponent(sessionId)}`, "DELETE");
}

/** Ferme toutes les sessions, celle-ci comprise, et efface les cookies ; le navigateur revient ensuite à la connexion. */
export async function logoutEverywhere(): Promise<Result> {
  const result = await send("/v1/auth/logout-all", "POST");
  if (!result.ok && result.kind !== "session") return result;
  await clearSessionCookies();
  return { ok: true };
}
