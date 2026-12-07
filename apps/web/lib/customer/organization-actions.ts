"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE, failureOf } from "@/lib/customer/action-failure";
import { getActiveCustomerOrganizationId } from "@/lib/customer/active-organization";
import type { OrganizationInput } from "@/lib/customer/organization";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Organisation (R30, F04, F08) : informations, rôles, retrait, droits délégués, invitations. En ligne seulement :
// une invitation prévient quelqu'un (ADR 0013), les autres changent les droits d'autres personnes. L'organisation
// vient de la session ; l'API vérifie les permissions et ses messages sont affichés tels quels.

type Result = { ok: true } | ActionFailure;

async function send(path: (organizationId: string) => string, method: string, body?: unknown): Promise<Result> {
  try {
    const organizationId = await getActiveCustomerOrganizationId();
    const accessToken = await getFreshAccessToken();
    if (!organizationId || !accessToken) return SESSION_LOST;
    const response = await apiFetch(`/v1/organizations/${encodeURIComponent(organizationId)}${path(organizationId)}`, {
      method,
      accessToken,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return response.ok ? { ok: true } : failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const orNull = (value: string) => (value.trim() ? value.trim() : null);
const member = (userId: string) => `/members/${encodeURIComponent(userId)}`;

export async function updateOrganization(input: OrganizationInput) {
  return send(() => "", "PATCH", {
    legal_name: input.legal_name.trim(),
    trade_name: orNull(input.trade_name),
    siret: orNull(input.siret.replace(/\s/g, "")),
    address_line1: orNull(input.address_line1),
    address_line2: orNull(input.address_line2),
    postal_code: orNull(input.postal_code),
    city: orNull(input.city),
  });
}

export async function changeMemberRole(userId: string, role: string) {
  return send(() => member(userId), "PATCH", { role });
}

export async function revokeMember(userId: string) {
  return send(() => `${member(userId)}/revoke`, "POST");
}

export async function setDelegatedPermissions(userId: string, permissions: string[]) {
  return send(() => `${member(userId)}/permissions`, "PUT", { delegated_permissions: permissions });
}

export async function inviteMember(email: string, role: string) {
  return send(() => "/invitations", "POST", { email: email.trim(), role });
}
