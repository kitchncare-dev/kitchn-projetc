import "server-only";

import type { AdminCoverage, AdminTechnicianProfile, DocumentTypeRow, TechnicianSummary } from "@/lib/admin/technicians";
import { apiFetch } from "@/lib/api/server";

// Lectures de la rubrique techniciens. `null` : session perdue (401) ; `undefined` : refusé ou introuvable.

async function read<T>(accessToken: string, path: string): Promise<T | null | undefined> {
  const response = await apiFetch(path, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 403 || response.status === 404) return undefined;
  if (!response.ok) throw new Error("Administration indisponible");
  return (await response.json()) as T;
}

export const PAGE_SIZE = 20;

export function fetchTechnicians(accessToken: string, filter: { status: string | null; q: string | null; page: number }) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((filter.page - 1) * PAGE_SIZE) });
  if (filter.status) params.set("status", filter.status);
  if (filter.q) params.set("q", filter.q);
  return read<{ items: TechnicianSummary[]; total: number }>(accessToken, `/v1/admin/technician-profiles?${params}`);
}

export const fetchTechnician = (accessToken: string, id: string) =>
  read<AdminTechnicianProfile>(accessToken, `/v1/admin/technician-profiles/${encodeURIComponent(id)}`);

export const fetchTechnicianCoverage = (accessToken: string, id: string) =>
  read<AdminCoverage>(accessToken, `/v1/admin/technician-profiles/${encodeURIComponent(id)}/coverage`);

export const fetchDocumentTypes = (accessToken: string) =>
  read<DocumentTypeRow[]>(accessToken, "/v1/admin/technician-document-types?include_inactive=true");
