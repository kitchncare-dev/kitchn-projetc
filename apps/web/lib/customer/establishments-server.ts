import "server-only";

import { apiFetch } from "@/lib/api/server";
import type { Establishment, EstablishmentLibrary } from "@/lib/customer/establishments";

// Lectures de R20 et R21. `null` : session perdue (401) ; `undefined` : introuvable (404 ou 403).

async function read<T>(accessToken: string, path: string): Promise<T | null | undefined> {
  const response = await apiFetch(path, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 404 || response.status === 403) return undefined;
  if (!response.ok) throw new Error("Établissements indisponibles");
  return (await response.json()) as T;
}

export const fetchEstablishments = (accessToken: string, organizationId: string, archived: boolean) =>
  read<{ items: Establishment[]; total: number }>(
    accessToken,
    `/v1/organizations/${encodeURIComponent(organizationId)}/establishments?limit=100${archived ? "&include_archived=true" : ""}`,
  );

export const fetchEstablishment = (accessToken: string, id: string) =>
  read<Establishment>(accessToken, `/v1/establishments/${encodeURIComponent(id)}`);

export const fetchEstablishmentLibraries = (accessToken: string, id: string) =>
  read<EstablishmentLibrary[]>(accessToken, `/v1/establishments/${encodeURIComponent(id)}/libraries`);

export const fetchEstablishmentAccess = (accessToken: string, id: string) =>
  read<{ establishment_id: string; user_ids: string[] }>(accessToken, `/v1/establishments/${encodeURIComponent(id)}/members`);
