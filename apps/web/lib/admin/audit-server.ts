import "server-only";

import type { AuditLog } from "@/lib/admin/audit";
import { apiFetch } from "@/lib/api/server";

// Lecture du journal d'audit (A15). `null` : session perdue (401) ; `undefined` : refusé ou filtre rejeté.

export const AUDIT_PAGE_SIZE = 50;

export type AuditFilter = {
  action: string | null;
  resource_type: string | null;
  resource_id: string | null;
  actor_user_id: string | null;
  organization_id: string | null;
  from: string | null;
  to: string | null;
  page: number;
};

export async function fetchAuditLogs(accessToken: string, filter: AuditFilter) {
  const params = new URLSearchParams({ limit: String(AUDIT_PAGE_SIZE), offset: String((filter.page - 1) * AUDIT_PAGE_SIZE) });
  for (const [key, value] of Object.entries(filter)) {
    if (key !== "page" && typeof value === "string" && value) params.set(key, value);
  }
  const response = await apiFetch(`/v1/admin/audit-logs?${params}`, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 400 || response.status === 403) return undefined;
  if (!response.ok) throw new Error("Journal indisponible");
  return (await response.json()) as { items: AuditLog[]; total: number };
}
