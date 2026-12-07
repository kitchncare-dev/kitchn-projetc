import "server-only";

import { cache } from "react";

import { apiFetch } from "@/lib/api/server";
import { getSessionContext } from "@/lib/session/context";
import type { Coverage, OnlineStatus } from "@/lib/technician/coverage";

// Contexte de l'espace technicien, lu une fois par requête (layout et pages partagent le résultat).

/** Session et organisation technicienne ; `null` sans session ou sans organisation technicienne. */
export const getTechnicianContext = cache(async () => {
  const session = await getSessionContext();
  if (!session) return null;
  // shortcut: une seule organisation technicienne par compte (indépendant).
  const organization = session.organizations.find((item) => item.type === "TECHNICIAN");
  if (!organization) return null;
  return { session, organization };
});

/** Profil d'activité (compétences, zone, disponibilités, conditions) ; `null` si l'API ne le donne pas. */
export const getCoverage = cache(async (accessToken: string): Promise<Coverage | null> => {
  try {
    const response = await apiFetch("/v1/me/technician-profile/coverage", { accessToken });
    if (!response.ok) return null;
    return (await response.json()) as Coverage;
  } catch {
    return null;
  }
});

/** Statut en ligne ; `null` si l'API ne répond pas (l'interrupteur est alors masqué). */
export async function getOnlineStatus(accessToken: string): Promise<OnlineStatus | null> {
  try {
    const response = await apiFetch("/v1/me/technician-profile/online-status", { accessToken });
    if (!response.ok) return null;
    return (await response.json()) as OnlineStatus;
  } catch {
    return null;
  }
}
