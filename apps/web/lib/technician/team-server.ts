import "server-only";

import { apiFetch } from "@/lib/api/server";
import type { TeamAssignment, TeamOffer } from "@/lib/technician/team";

// Lectures de l'équipe pour son responsable (R14) ; `null` si l'API ne répond pas (le bloc propose de recharger).

export async function fetchTeamOffers(accessToken: string, organizationId: string): Promise<TeamOffer[] | null> {
  try {
    const response = await apiFetch(`/v1/organizations/${organizationId}/team-offers`, { accessToken });
    if (!response.ok) return null;
    return ((await response.json()) as { items: TeamOffer[] }).items;
  } catch {
    return null;
  }
}

export async function fetchTeamAssignments(
  accessToken: string,
  organizationId: string,
): Promise<TeamAssignment[] | null> {
  try {
    const response = await apiFetch(`/v1/organizations/${organizationId}/team-assignments`, { accessToken });
    if (!response.ok) return null;
    return ((await response.json()) as { items: TeamAssignment[] }).items;
  } catch {
    return null;
  }
}
