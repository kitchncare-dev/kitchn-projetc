import "server-only";

import type { PlatformKpis } from "@/lib/admin/kpis";
import { apiFetch } from "@/lib/api/server";

// Lecture des indicateurs d'un mois. `null` : session perdue (401) ; `undefined` : refusé (403).
export async function fetchPlatformKpis(accessToken: string, month: string): Promise<PlatformKpis | null | undefined> {
  const response = await apiFetch(`/v1/admin/kpis?month=${encodeURIComponent(month)}`, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 403) return undefined;
  if (!response.ok) throw new Error("Indicateurs indisponibles");
  return (await response.json()) as PlatformKpis;
}
