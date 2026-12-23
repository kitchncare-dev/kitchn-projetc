import "server-only";

import { apiFetch } from "@/lib/api/server";
import type { OwnSparePart, SparePart, SparePartIntegration, SparePartsPage } from "@/lib/spare-parts/types";

// Lectures des pièces détachées (F31) ; `null` si l'API ne répond pas (la page propose de réessayer).

export const SPARE_PARTS_PAGE_SIZE = 20;

export async function searchSpareParts(
  accessToken: string,
  query: { q?: string; nearest: boolean; fromEstablishmentId?: string; page: number },
): Promise<SparePartsPage | null> {
  const params = new URLSearchParams({
    limit: String(SPARE_PARTS_PAGE_SIZE),
    offset: String((query.page - 1) * SPARE_PARTS_PAGE_SIZE),
    sort: query.nearest ? "NEAREST" : "RECENT",
  });
  if (query.q) params.set("q", query.q);
  if (query.fromEstablishmentId) params.set("from_establishment_id", query.fromEstablishmentId);
  try {
    const response = await apiFetch(`/v1/spare-parts?${params.toString()}`, { accessToken });
    return response.ok ? ((await response.json()) as SparePartsPage) : null;
  } catch {
    return null;
  }
}

export type OwnSparePartsPage = { items: OwnSparePart[]; total: number; visible: boolean };

/** Mes pièces, paginées (20 par page) et filtrées par `q` (nom, marque, référence, référence interne). */
export async function fetchOwnSpareParts(
  accessToken: string,
  organizationId: string,
  query: { q?: string; page?: number; limit?: number } = {},
): Promise<OwnSparePartsPage | null> {
  const limit = query.limit ?? SPARE_PARTS_PAGE_SIZE;
  const params = new URLSearchParams({ limit: String(limit), offset: String(((query.page ?? 1) - 1) * limit) });
  if (query.q) params.set("q", query.q);
  try {
    const response = await apiFetch(`/v1/organizations/${organizationId}/spare-parts?${params.toString()}`, {
      accessToken,
    });
    return response.ok ? ((await response.json()) as OwnSparePartsPage) : null;
  } catch {
    return null;
  }
}

export async function fetchSparePartIntegration(
  accessToken: string,
  organizationId: string,
): Promise<SparePartIntegration | null> {
  try {
    const response = await apiFetch(`/v1/organizations/${organizationId}/spare-parts/integration`, { accessToken });
    return response.ok ? ((await response.json()) as SparePartIntegration) : null;
  } catch {
    return null;
  }
}

/** Une pièce publiée ; `"not_found"` si elle n'existe pas ou n'est plus visible, `null` si l'API ne répond pas. */
export async function fetchSparePart(accessToken: string, partId: string): Promise<SparePart | "not_found" | null> {
  try {
    const response = await apiFetch(`/v1/spare-parts/${encodeURIComponent(partId)}`, { accessToken });
    if (response.status === 404 || response.status === 400) return "not_found";
    return response.ok ? ((await response.json()) as SparePart) : null;
  } catch {
    return null;
  }
}
