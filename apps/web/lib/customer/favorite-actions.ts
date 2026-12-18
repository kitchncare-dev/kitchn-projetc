"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import { getActiveCustomerOrganizationId } from "@/lib/customer/active-organization";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Techniciens favoris (R03, R30) : en ligne seulement (l'API vérifie que le technicien a servi l'organisation).
// L'organisation vient de la session, jamais du navigateur.

type Result = { ok: true } | ActionFailure;

async function favorite(technicianProfileId: string, method: "PUT" | "DELETE"): Promise<Result> {
  try {
    const [accessToken, organizationId] = await Promise.all([getFreshAccessToken(), getActiveCustomerOrganizationId()]);
    if (!accessToken || !organizationId) return SESSION_LOST;
    const response = await apiFetch(
      `/v1/organizations/${encodeURIComponent(organizationId)}/favorite-technicians/${encodeURIComponent(technicianProfileId)}`,
      { method, accessToken },
    );
    return response.ok ? { ok: true } : failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

export async function addFavoriteTechnician(technicianProfileId: string): Promise<Result> {
  return favorite(technicianProfileId, "PUT");
}

export async function removeFavoriteTechnician(technicianProfileId: string): Promise<Result> {
  return favorite(technicianProfileId, "DELETE");
}
