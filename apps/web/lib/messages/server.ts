import "server-only";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { NO_STORE, bffError, sessionLost, storedMediaResponse } from "@/lib/bff/server";
import { GENERIC, SESSION_LOST, failureOf, idempotency } from "@/lib/customer/action-failure";
import { safeId } from "@/lib/customer/equipment-server";
import type { Conversation, Message, SendResult } from "@/lib/messages/types";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Messagerie (F22) côté serveur : lecture de la conversation, envoi d'un message (confirmé en ligne, jamais mis
// en file : il prévient l'autre côté, ADR 0013), lien vers une photo. `path` : base API de la conversation,
// `/v1/service-requests/{id}/messages` (restaurateur) ou `/v1/assignments/{id}/messages` (technicien).

export const requestMessagesPath = (requestId: string) =>
  `/v1/service-requests/${encodeURIComponent(requestId)}/messages`;
export const missionMessagesPath = (assignmentId: string) =>
  `/v1/assignments/${encodeURIComponent(assignmentId)}/messages`;

/** Conversation ; `null` : session perdue (401) ; `undefined` : introuvable ou indisponible. */
export async function fetchConversation(accessToken: string, path: string): Promise<Conversation | null | undefined> {
  try {
    const response = await apiFetch(path, { accessToken });
    if (response.status === 401) return null;
    if (!response.ok) return undefined;
    return (await response.json()) as Conversation;
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return undefined;
    throw cause;
  }
}

/** Envoi : texte en JSON, ou multipart avec la photo (l'API vérifie type, taille et longueur). */
export async function sendMessage(path: string, formData: FormData, key: string): Promise<SendResult> {
  const text = formData.get("body");
  const body = typeof text === "string" ? text.trim() : "";
  const file = formData.get("file");
  const photo = file instanceof File && file.size > 0 ? file : null;
  if (!body && !photo) return { ok: false, kind: "rejected", message: "Écrivez un message ou joignez une photo." };
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return { ok: false, kind: SESSION_LOST.kind, message: SESSION_LOST.message };
    let payload: BodyInit = JSON.stringify({ body });
    if (photo) {
      const multipart = new FormData();
      if (body) multipart.set("body", body);
      multipart.set("file", photo, photo.name);
      payload = multipart;
    }
    const response = await apiFetch(path, {
      method: "POST",
      accessToken,
      headers: idempotency(key),
      body: payload,
      signal: AbortSignal.timeout(60_000),
    });
    if (response.ok) return { ok: true, message: (await response.json()) as Message };
    const failure = await failureOf(response, "Ce message a peut-être déjà été envoyé. Rechargez la page.");
    return { ok: false, kind: failure.kind, message: failure.message };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return { ok: false, kind: "unavailable", message: GENERIC.unavailable };
    throw cause;
  }
}

/** Lecture JSON d'une conversation relayée telle quelle ; `suffix` : chemin ou paramètre ajouté, déjà vérifié. */
async function relayMessages(path: (id: string) => string, id: string, suffix: string): Promise<Response> {
  const safe = safeId(id);
  if (!safe) return bffError(404, "Conversation introuvable", "not_found");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const response = await apiFetch(`${path(safe)}${suffix}`, { accessToken });
    if (response.status === 401) return sessionLost();
    if (!response.ok) return bffError(404, "Conversation introuvable", "not_found");
    return Response.json(await response.json(), { headers: NO_STORE });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError)
      return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}

/**
 * Gestionnaire GET /bff/…/messages : conversation relue par le navigateur pendant que la messagerie est ouverte.
 * `?apres=<message>` : seulement ce qui est arrivé depuis ce message.
 */
export function conversationResponse(request: Request, path: (id: string) => string, id: string): Promise<Response> {
  const after = safeId(new URL(request.url).searchParams.get("apres") ?? "");
  return relayMessages(path, id, after ? `?after=${after}` : "");
}

/** Gestionnaire GET /bff/…/messages/non-lus : le nombre seul, sans la conversation. */
export function unreadMessagesResponse(path: (id: string) => string, id: string): Promise<Response> {
  return relayMessages(path, id, "/unread-count");
}

/** Gestionnaire GET /bff/…/messages/{messageId} : photo ou vidéo du message (et son aperçu), voir storedMediaResponse. */
export async function messagePhotoResponse(
  request: Request,
  path: (id: string) => string,
  id: string,
  messageId: string,
) {
  const safe = safeId(id);
  const safeMessage = safeId(messageId);
  if (!safe || !safeMessage) return bffError(404, "Photo introuvable", "not_found");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    return await storedMediaResponse(request, `${path(safe)}/${safeMessage}/photo`, accessToken, apiFetch, "Photo introuvable");
  } catch (cause) {
    if (cause instanceof ApiUnavailableError)
      return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}

/**
 * Gestionnaire POST /bff/…/messages/read : la messagerie est ouverte à l'écran, les messages reçus jusqu'ici sont
 * lus (pastille remise à zéro). Pas de file hors ligne : sans réseau, la pastille revient à la prochaine lecture.
 */
export async function conversationReadResponse(path: (id: string) => string, id: string): Promise<Response> {
  const safe = safeId(id);
  if (!safe) return bffError(404, "Conversation introuvable", "not_found");
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const response = await apiFetch(`${path(safe)}/read`, { method: "POST", accessToken });
    if (response.status === 401) return sessionLost();
    if (!response.ok) return bffError(404, "Conversation introuvable", "not_found");
    return new Response(null, { status: 204, headers: NO_STORE });
  } catch (cause) {
    if (cause instanceof ApiUnavailableError)
      return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
