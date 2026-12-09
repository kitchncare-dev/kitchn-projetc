"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { GENERIC, SESSION_LOST, UNAVAILABLE, failureOf, idempotency } from "@/lib/customer/action-failure";
import type { PhotoKind, ReportInput } from "@/lib/intervention";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Intervention (T13, F16) : démarrage, compte rendu, photos, fin, clôture avec le seul rapport. Toutes confirmées
// en ligne (ADR 0013) : la fin et la clôture préviennent le client et déclenchent le paiement. L'API contrôle le
// code de démarrage, le statut du devis et le compte rendu ; ses messages sont affichés tels quels.

type Result = { ok: true } | ActionFailure;

async function send(path: string, init: { method?: string; body?: unknown; key?: string } = {}): Promise<Result> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(path, {
      method: init.method ?? "POST",
      accessToken,
      headers: idempotency(init.key),
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    return response.ok ? { ok: true } : failureOf(response);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}

const base = (id: string) => `/v1/assignments/${encodeURIComponent(id)}`;

/** Démarrer : sans code pour une réparation immédiate, avec le code du restaurateur au créneau planifié. */
export async function startIntervention(assignmentId: string, startCode?: string) {
  return send(`${base(assignmentId)}/intervention`, { body: startCode ? { start_code: startCode } : {} });
}

/** Compte rendu, enregistrable autant de fois que voulu avant la fin. */
export async function saveInterventionReport(assignmentId: string, input: ReportInput) {
  return send(`${base(assignmentId)}/intervention/report`, { method: "PUT", body: input });
}

/** Photo avant / après (multipart transmis tel quel à l'API, qui vérifie type et taille). */
export async function addInterventionPhoto(
  assignmentId: string,
  kind: PhotoKind,
  formData: FormData,
  key: string,
): Promise<Result> {
  const file = formData.get("file");
  if (!(file instanceof File) || file.size === 0)
    return { ok: false, kind: "rejected", message: "Photo illisible : choisissez-la de nouveau." };
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const body = new FormData();
    body.set("kind", kind);
    body.set("file", file, file.name);
    const response = await apiFetch(`${base(assignmentId)}/intervention/photos`, {
      method: "POST",
      accessToken,
      headers: idempotency(key),
      body,
      signal: AbortSignal.timeout(60_000),
    });
    if (response.ok) return { ok: true };
    const failure = await failureOf(response);
    return { ...failure, message: `${file.name} : ${failure.message}` };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return { ok: false, kind: "unavailable", message: GENERIC.unavailable };
    throw cause;
  }
}

export async function removeInterventionPhoto(assignmentId: string, photoId: string) {
  return send(`${base(assignmentId)}/intervention/photos/${encodeURIComponent(photoId)}/remove`);
}

/** Fin de l'intervention : la demande est clôturée, le client prévenu. */
export async function completeIntervention(assignmentId: string, key: string) {
  return send(`${base(assignmentId)}/intervention/complete`, { key });
}

/** Clôture avec le seul rapport de diagnostic (sans devis, devis refusé ou expiré). */
export async function closeWithReport(assignmentId: string, key: string) {
  return send(`${base(assignmentId)}/close`, { key });
}
