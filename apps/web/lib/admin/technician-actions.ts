"use server";

import { DECISIONS, type DocumentTypeInput } from "@/lib/admin/technicians";
import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { adminFailureOf } from "@/lib/admin/action-failure";
import { SESSION_LOST, UNAVAILABLE } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Décisions de l'administration sur les techniciens (A21, A22). En ligne seulement : chaque décision est
// notifiée au technicien et auditée par l'API, qui vérifie la permission et la transition.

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

const ACTION_PATH: Record<string, string> = {
  start_review: "start-review",
  accept: "accept",
  request_changes: "request-changes",
  refuse: "refuse",
  suspend: "suspend",
  reinstate: "reinstate",
};

export async function decideTechnician(profileId: string, action: string, reason: string): Promise<Result> {
  const path = ACTION_PATH[action];
  if (!path) return { ok: false, kind: "rejected", message: "Action inconnue." };
  const trimmed = reason.trim();
  const body = DECISIONS[action].reason === "none" ? undefined : trimmed ? { reason: trimmed } : {};
  return send(`/v1/admin/technician-profiles/${encodeURIComponent(profileId)}/${path}`, "POST", body);
}

export async function decideDocument(documentId: string, action: "accept" | "reject", reason: string): Promise<Result> {
  return send(
    `/v1/admin/technician-documents/${encodeURIComponent(documentId)}/${action}`,
    "POST",
    action === "reject" ? { reason: reason.trim() } : undefined,
  );
}

export async function createDocumentType(code: string, input: DocumentTypeInput): Promise<Result> {
  return send("/v1/admin/technician-document-types", "POST", {
    code: code.trim().toUpperCase(),
    label: input.label.trim(),
    ...(input.description.trim() ? { description: input.description.trim() } : {}),
    is_required: input.is_required,
    requires_expiry: input.requires_expiry,
  });
}

export async function updateDocumentType(id: string, input: DocumentTypeInput): Promise<Result> {
  return send(`/v1/admin/technician-document-types/${encodeURIComponent(id)}`, "PATCH", {
    label: input.label.trim(),
    description: input.description.trim() || null,
    is_required: input.is_required,
    requires_expiry: input.requires_expiry,
    is_active: input.is_active,
  });
}
