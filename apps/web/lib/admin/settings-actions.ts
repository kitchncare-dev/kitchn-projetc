"use server";

import { adminFailureOf } from "@/lib/admin/action-failure";
import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Nouvelle version des paramètres (A41, A42). En ligne seulement (ADR 0013) : l'API valide, versionne et audite.

type Result = { ok: true } | ActionFailure;

async function put(path: string, body: Record<string, number>): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, { method: "PUT", accessToken, body: JSON.stringify(body) });
    return response.ok ? { ok: true } : adminFailureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

export async function updateDispatchSettings(input: Record<string, number>) {
  return put("/v1/admin/dispatch-settings", input);
}

export async function updateQuoteSettings(input: Record<string, number>) {
  return put("/v1/admin/quote-settings", input);
}
