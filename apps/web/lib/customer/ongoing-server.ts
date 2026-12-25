import "server-only";

import { apiFetch } from "@/lib/api/server";

import type { OngoingIntervention, OngoingPage } from "./ongoing";

/** Interventions en cours de l'organisation (API) ; `null` si la session a expiré (401). */
export async function fetchOngoing(accessToken: string, organizationId: string): Promise<OngoingPage | null> {
  const response = await apiFetch(`/v1/organizations/${encodeURIComponent(organizationId)}/ongoing-interventions`, {
    accessToken,
  });
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Interventions en cours indisponibles");
  const body = (await response.json()) as { items: OngoingIntervention[] };
  return { items: body.items, fetchedAt: Date.now() };
}
