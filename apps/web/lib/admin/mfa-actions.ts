"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { qrPath } from "@/lib/admin/qr";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Second facteur de l'équipe de la plateforme (A01, A02, F06). En ligne seulement, rien n'est gardé sur
// l'appareil : le secret et la phrase de secours ne passent que dans la réponse, affichés une seule fois.

async function send<T>(path: string, body?: unknown): Promise<{ ok: true; data: T } | ActionFailure> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(`/v1/auth/mfa${path}`, {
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

export async function startMfaSetup() {
  const result = await send<{ secret: string; otpauth_url: string }>("/setup");
  return result.ok ? { ok: true as const, data: { ...result.data, qr: qrPath(result.data.otpauth_url) } } : result;
}

export async function verifyMfaCode(code: string) {
  return send<{ enabled: boolean; session_verified: boolean; recovery_phrase: string | null }>("/verify", {
    code: code.replace(/\s/g, ""),
  });
}

export async function recoverMfa(phrase: string) {
  return send<unknown>("/recover", { recovery_phrase: phrase.trim() });
}
