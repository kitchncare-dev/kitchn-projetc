import "server-only";

import { apiFetch } from "@/lib/api/server";
import type { Invitation, Member, MemberPermissions, OrganizationInfo } from "@/lib/customer/organization";
import type { FavoriteTechnician } from "@/lib/customer/technician-card";

// Lectures de R30. `null` : session perdue (401) ; `undefined` : refusé ou introuvable (403, 404).

async function read<T>(accessToken: string, path: string): Promise<T | null | undefined> {
  const response = await apiFetch(path, { accessToken });
  if (response.status === 401) return null;
  if (response.status === 404 || response.status === 403) return undefined;
  if (!response.ok) throw new Error("Organisation indisponible");
  return (await response.json()) as T;
}

const base = (id: string) => `/v1/organizations/${encodeURIComponent(id)}`;

export const fetchOrganization = (accessToken: string, id: string) => read<OrganizationInfo>(accessToken, base(id));

export const fetchMembers = (accessToken: string, id: string) =>
  read<{ items: Member[]; total: number }>(accessToken, `${base(id)}/members?limit=100`);

export const fetchMemberPermissions = (accessToken: string, id: string, userId: string) =>
  read<MemberPermissions>(accessToken, `${base(id)}/members/${encodeURIComponent(userId)}/permissions`);

export const fetchInvitations = (accessToken: string, id: string) => read<Invitation[]>(accessToken, `${base(id)}/invitations`);

/** Techniciens favoris de l'organisation (prévenus en premier de ses demandes). */
export function fetchFavoriteTechnicians(accessToken: string, organizationId: string) {
  return read<{ items: FavoriteTechnician[] }>(
    accessToken,
    `/v1/organizations/${encodeURIComponent(organizationId)}/favorite-technicians`,
  );
}
