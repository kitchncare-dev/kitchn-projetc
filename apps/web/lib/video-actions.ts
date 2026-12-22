"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { GENERIC, SESSION_LOST, UNAVAILABLE, failureOf, idempotency } from "@/lib/customer/action-failure";
import { safeId } from "@/lib/customer/equipment-server";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";
import type { VideoCapabilities, VideoTarget } from "@/lib/video-upload";

// Vidéos d'intervention (ADR 0026) : le navigateur envoie la vidéo directement au stockage, en trois temps :
//   1. prepareVideoUpload : l'API vérifie droits, type, taille et limites, puis ouvre une session de dépôt ;
//   2. le navigateur y dépose le fichier (lib/video-upload.ts), sans passer par le front ni par l'API ;
//   3. completeVideoUpload : l'API vérifie la réception et crée la pièce jointe ou le message ; la conversion suit.
// Toujours en ligne : une vidéo n'entre jamais dans la file des actions hors ligne (trop lourde, ADR 0013).
// Rien n'est décidé ici : les cibles possibles sont fixées ci-dessous, l'API contrôle tout le reste.

const BASES: Record<VideoTarget["kind"], (id: string) => string> = {
  request: (id) => `/v1/service-requests/${id}`,
  "request-messages": (id) => `/v1/service-requests/${id}/messages`,
  "mission-messages": (id) => `/v1/assignments/${id}/messages`,
};

function basePath(target: VideoTarget): string | null {
  const id = safeId(target.id);
  const base = BASES[target.kind];
  return id && base ? base(encodeURIComponent(id)) : null;
}

const NOT_FOUND: ActionFailure = { ok: false, kind: "rejected", message: "Envoi impossible ici." };

/** Vidéos disponibles ? `null` : on ne sait pas (hors ligne, session perdue) ; l'interface n'affiche pas le bouton. */
export async function videoCapabilities(): Promise<VideoCapabilities | null> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return null;
    const response = await apiFetch("/v1/me/media-capabilities", { accessToken });
    if (!response.ok) return null;
    const { video } = (await response.json()) as {
      video: { enabled: boolean; max_duration_s: number; max_bytes: number; accepted_types: string[] };
    };
    return {
      enabled: video.enabled,
      maxDurationS: video.max_duration_s,
      maxBytes: video.max_bytes,
      acceptedTypes: video.accepted_types,
    };
  } catch {
    return null;
  }
}

export async function prepareVideoUpload(
  target: VideoTarget,
  file: { name: string; type: string; size: number },
): Promise<{ ok: true; uploadId: string; uploadUrl: string } | ActionFailure> {
  const base = basePath(target);
  if (!base) return NOT_FOUND;
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(`${base}/videos`, {
      method: "POST",
      accessToken,
      body: JSON.stringify({ file_name: file.name.slice(0, 255) || "video", content_type: file.type, size_bytes: file.size }),
    });
    if (!response.ok) return failureOf(response);
    const prepared = (await response.json()) as { upload_id: string; upload_url: string };
    if (!/^(https|memory):\/\//.test(prepared.upload_url)) return UNAVAILABLE;
    return { ok: true, uploadId: prepared.upload_id, uploadUrl: prepared.upload_url };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return { ok: false, kind: "unavailable", message: GENERIC.unavailable };
    throw cause;
  }
}

/** Fin d'envoi : pièce jointe (brouillon de demande) ou message (texte facultatif) renvoyé par l'API. */
export async function completeVideoUpload<T>(
  target: VideoTarget,
  uploadId: string,
  body: string | null,
  key: string,
): Promise<{ ok: true; result: T } | ActionFailure> {
  const base = basePath(target);
  const upload = safeId(uploadId);
  if (!base || !upload) return NOT_FOUND;
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch(`${base}/videos/${encodeURIComponent(upload)}/complete`, {
      method: "POST",
      accessToken,
      headers: idempotency(key),
      body: JSON.stringify(target.kind === "request" ? {} : { body: body?.trim() || null }),
    });
    if (!response.ok) return failureOf(response, "Cette vidéo a peut-être déjà été envoyée. Rechargez la page.");
    return { ok: true, result: (await response.json()) as T };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return { ok: false, kind: "unavailable", message: GENERIC.unavailable };
    throw cause;
  }
}
