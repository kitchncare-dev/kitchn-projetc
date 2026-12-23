import "server-only";

import { apiFetch } from "@/lib/api/server";
import {
  EQUIPMENT_PAGE_SIZE,
  type EquipmentFilters,
  type EquipmentPage,
  type Library,
} from "@/lib/customer/equipment";

const SAFE_ID = /^[A-Za-z0-9-]{1,64}$/;

/** Identifiant transmis à l'API seulement s'il est bien formé (sinon ignoré) ; l'API valide le reste. */
export const safeId = (value: string | null | undefined) =>
  value && SAFE_ID.test(value) ? value : undefined;

/** Une page des équipements de l'organisation (API) ; `null` si l'API répond 401. */
export async function fetchEquipmentPage(
  accessToken: string,
  organizationId: string,
  filters: EquipmentFilters,
): Promise<EquipmentPage | null> {
  const query = new URLSearchParams({
    limit: String(EQUIPMENT_PAGE_SIZE),
    offset: String((filters.page - 1) * EQUIPMENT_PAGE_SIZE),
  });
  const establishmentId = safeId(filters.establishmentId);
  if (establishmentId) query.set("establishment_id", establishmentId);
  const libraryId = safeId(filters.libraryId);
  if (libraryId) query.set("library_id", libraryId);
  if (filters.archived) query.set("include_archived", "true");
  if (filters.q) query.set("q", filters.q);
  const response = await apiFetch(
    `/v1/organizations/${encodeURIComponent(organizationId)}/equipment?${query}`,
    { accessToken },
  );
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Équipements indisponibles");
  const body = (await response.json()) as Omit<EquipmentPage, "fetchedAt">;
  return { items: body.items, total: body.total, fetchedAt: Date.now() };
}

/** Bibliothèques de l'organisation dans les établissements accessibles ; `null` si l'API répond 401. */
export async function fetchLibraries(
  accessToken: string,
  organizationId: string,
): Promise<Library[] | null> {
  const response = await apiFetch(
    `/v1/organizations/${encodeURIComponent(organizationId)}/libraries`,
    { accessToken },
  );
  if (response.status === 401) return null;
  if (!response.ok) throw new Error("Bibliothèques indisponibles");
  return (await response.json()) as Library[];
}
