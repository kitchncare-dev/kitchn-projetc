"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { adminFailureOf } from "@/lib/admin/action-failure";
import { SESSION_LOST, UNAVAILABLE } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Actions de l'administration sur les comptes et les organisations (A11, A13). En ligne seulement : chaque
// action est auditée par l'API, qui vérifie la permission et refuse les cas interdits (son propre compte,
// dernier super-administrateur…).

type Result = { ok: true } | ActionFailure;

async function send(path: string, method: string, body?: unknown): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, {
      method,
      accessToken,
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    return response.ok ? { ok: true } : adminFailureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const target = (kind: "user" | "organization", id: string) =>
  `/v1/admin/${kind === "user" ? "users" : "organizations"}/${encodeURIComponent(id)}`;

export async function setSuspension(
  kind: "user" | "organization",
  id: string,
  action: "suspend" | "reactivate",
  reason: string,
): Promise<Result> {
  if (action !== "suspend" && action !== "reactivate") return { ok: false, kind: "rejected", message: "Action inconnue." };
  return send(`${target(kind, id)}/${action}`, "POST", { reason: reason.trim() });
}

export async function assignRole(userId: string, roleId: string): Promise<Result> {
  return send(`${target("user", userId)}/roles`, "POST", { role_id: roleId });
}

export async function removeRole(userId: string, roleId: string): Promise<Result> {
  return send(`${target("user", userId)}/roles/${encodeURIComponent(roleId)}`, "DELETE");
}

/** Remplace l'ensemble des permissions d'un rôle (A14). */
export async function setRolePermissions(roleId: string, permissionCodes: string[]): Promise<Result> {
  return send(`/v1/admin/roles/${encodeURIComponent(roleId)}/permissions`, "PUT", { permission_codes: [...new Set(permissionCodes)] });
}
