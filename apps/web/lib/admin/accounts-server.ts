import "server-only";

import type { AdminOrganization, AdminOrganizationDetail, AdminUser, AdminUserDetail, PlatformRole } from "@/lib/admin/accounts";
import { apiFetch } from "@/lib/api/server";

// Lectures des rubriques utilisateurs et organisations. `null` : session perdue (401) ; `undefined` : refusé ou introuvable.

async function read<T>(accessToken: string, path: string): Promise<T | null | undefined> {
  const response = await apiFetch(path, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 403 || response.status === 404) return undefined;
  if (!response.ok) throw new Error("Administration indisponible");
  return (await response.json()) as T;
}

export const PAGE_SIZE = 20;

type Filter = { q: string | null; page: number } & Record<string, string | number | null>;

function query(filter: Filter) {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), offset: String((filter.page - 1) * PAGE_SIZE) });
  for (const [key, value] of Object.entries(filter)) {
    if (key !== "page" && value !== null && value !== "") params.set(key, String(value));
  }
  return params;
}

export const fetchUsers = (accessToken: string, filter: { q: string | null; status: string | null; page: number }) =>
  read<{ items: AdminUser[]; total: number }>(accessToken, `/v1/admin/users?${query(filter)}`);

export const fetchUser = (accessToken: string, id: string) =>
  read<AdminUserDetail>(accessToken, `/v1/admin/users/${encodeURIComponent(id)}`);

/** Rôles plateforme seulement (les rôles d'organisation ne s'attribuent pas ici). */
export async function fetchPlatformRoles(accessToken: string) {
  const roles = await read<PlatformRole[]>(accessToken, "/v1/admin/roles");
  return roles ? roles.filter((role) => role.scope === "PLATFORM") : roles;
}

export const fetchOrganizations = (
  accessToken: string,
  filter: { q: string | null; type: string | null; status: string | null; page: number },
) => read<{ items: AdminOrganization[]; total: number }>(accessToken, `/v1/admin/organizations?${query(filter)}`);

export const fetchOrganization = (accessToken: string, id: string) =>
  read<AdminOrganizationDetail>(accessToken, `/v1/admin/organizations/${encodeURIComponent(id)}`);

/** Tous les rôles (plateforme, restaurateur, technicien) et le catalogue des permissions (A14). */
export const fetchRoles = (accessToken: string) => read<PlatformRole[]>(accessToken, "/v1/admin/roles");

export const fetchPermissions = (accessToken: string) =>
  read<{ id: string; code: string; description: string | null }[]>(accessToken, "/v1/admin/permissions");
