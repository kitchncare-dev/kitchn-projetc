// Vidéos d'intervention côté navigateur (ADR 0026) : contrôle avant l'envoi (type, taille, durée), dépôt direct au
// stockage avec la progression, puis fin d'envoi par l'action serveur. La vidéo d'origine part telle quelle :
// la conversion (meilleure qualité possible, 1080p au plus, 45 s) est faite ensuite par le job de l'API.

import type { ActionFailure } from "@/lib/offline/outbox";
import { completeVideoUpload, prepareVideoUpload } from "@/lib/video-actions";

export type VideoTarget = {
  /** Brouillon de demande, conversation vue par le restaurateur, ou par le technicien. */
  kind: "request" | "request-messages" | "mission-messages";
  id: string;
};

export type VideoCapabilities = {
  enabled: boolean;
  maxDurationS: number;
  maxBytes: number;
  acceptedTypes: string[];
};

/** Choix du fichier : formats des téléphones (MP4, MOV de l'iPhone, WebM, MKV). */
export const VIDEO_ACCEPT = "video/mp4,video/quicktime,video/webm,video/x-matroska";

/** Durée lue par le navigateur, en secondes ; `null` s'il ne sait pas lire ce format (contrôle laissé à l'API). */
export function readVideoDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const video = document.createElement("video");
    const url = URL.createObjectURL(file);
    const done = (value: number | null) => {
      URL.revokeObjectURL(url);
      video.removeAttribute("src");
      resolve(value);
    };
    const timer = window.setTimeout(() => done(null), 10_000);
    video.preload = "metadata";
    video.muted = true;
    video.onloadedmetadata = () => {
      window.clearTimeout(timer);
      done(Number.isFinite(video.duration) ? video.duration : null);
    };
    video.onerror = () => {
      window.clearTimeout(timer);
      done(null);
    };
    video.src = url;
  });
}

/** Vidéo refusée avant l'envoi : le message dit pourquoi et quoi faire ; `null` si elle peut partir. */
export async function checkVideo(file: File, capabilities: VideoCapabilities): Promise<string | null> {
  if (!capabilities.acceptedTypes.includes(file.type))
    return `${file.name} : format non reconnu. Envoyez une vidéo MP4, MOV ou WebM.`;
  if (file.size > capabilities.maxBytes)
    return `${file.name} : vidéo trop lourde (${Math.round(capabilities.maxBytes / 1_048_576)} Mo au plus). Raccourcissez-la.`;
  const duration = await readVideoDuration(file);
  // Une demi-seconde de tolérance : les téléphones arrondissent la durée affichée
  if (duration !== null && duration > capabilities.maxDurationS + 0.5)
    return `${file.name} dure ${Math.round(duration)} secondes : ${capabilities.maxDurationS} secondes au plus. Coupez-la avant de l’envoyer.`;
  return null;
}

/** Dépôt du fichier dans la session ouverte par l'API (PUT unique, reprise gérée par un nouvel essai complet). */
function putVideo(url: string, file: File, onProgress: (ratio: number) => void, signal?: AbortSignal): Promise<boolean> {
  // Hors de Cloud Run, l'API garde les vidéos en mémoire : rien à déposer (développement et tests)
  if (url.startsWith("memory://")) return Promise.resolve(true);
  return new Promise((resolve) => {
    const request = new XMLHttpRequest();
    request.open("PUT", url);
    request.setRequestHeader("content-type", file.type);
    request.upload.onprogress = (event) => {
      if (event.lengthComputable) onProgress(event.loaded / event.total);
    };
    request.onload = () => resolve(request.status >= 200 && request.status < 300);
    request.onerror = () => resolve(false);
    request.onabort = () => resolve(false);
    signal?.addEventListener("abort", () => request.abort(), { once: true });
    request.send(file);
  });
}

/**
 * Vidéos déjà déposées dont la fin d'envoi n'a pas abouti, par clé d'idempotence : un nouvel essai reprend
 * la même fiche (même chemin, donc même clé valable) sans renvoyer le fichier.
 */
const deposited = new Map<string, string>();

/** Envoi complet d'une vidéo : préparation, dépôt (progression de 0 à 1), fin d'envoi. */
export async function uploadVideo<T>(
  target: VideoTarget,
  file: File,
  options: { body?: string | null; key: string; onProgress?: (ratio: number) => void; signal?: AbortSignal },
): Promise<{ ok: true; result: T } | ActionFailure> {
  let uploadId = deposited.get(options.key);
  if (!uploadId) {
    const prepared = await prepareVideoUpload(target, { name: file.name, type: file.type, size: file.size });
    if (!prepared.ok) return { ...prepared, message: `${file.name} : ${prepared.message}` };
    const sent = await putVideo(prepared.uploadUrl, file, options.onProgress ?? (() => undefined), options.signal);
    if (!sent)
      return {
        ok: false,
        kind: "unavailable",
        message: `${file.name} n’a pas pu être envoyée. Vérifiez la connexion, puis réessayez.`,
      };
    uploadId = prepared.uploadId;
    deposited.set(options.key, uploadId);
  }
  options.onProgress?.(1);
  const completed = await completeVideoUpload<T>(target, uploadId, options.body ?? null, options.key);
  // Réussite, ou refus définitif (vidéo absente, déjà reçue, limite) : le prochain essai repart de zéro.
  // Panne passagère ou session perdue : la vidéo déposée est gardée pour le nouvel essai.
  if (completed.ok || completed.kind === "conflict" || completed.kind === "rejected") deposited.delete(options.key);
  return completed;
}
