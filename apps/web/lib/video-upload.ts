// Vidéos d'intervention côté navigateur (ADR 0026) : contrôle avant l'envoi (type, taille, durée), dépôt direct au
// stockage avec la progression, puis fin d'envoi par l'action serveur. La vidéo part dans sa qualité d'origine, réduite à
// ses 45 premières secondes si elle est plus longue : la conversion (meilleure qualité possible, 1080p au plus, 45 s) est faite ensuite par le job de l'API.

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

/** Durée lue par le navigateur, en secondes ; `null` s'il ne sait pas lire ce format. */
function readVideoDuration(file: File): Promise<number | null> {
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

export type PreparedVideo =
  /** `shortened` : seules les premières secondes partent, à dire avant l'envoi. */
  | { ok: true; file: File; shortened: boolean }
  /** Le message dit pourquoi et quoi faire. */
  | { ok: false; message: string };

/** Ce qui est dit d'une vidéo trop longue, avant l'envoi. */
export const shortenedNotice = (capabilities: VideoCapabilities) =>
  `Vidéo trop longue : seules les ${capabilities.maxDurationS} premières secondes seront envoyées.`;

/** Vidéo prête à partir : contrôlée, et réduite à ses premières secondes si elle est trop longue. */
export async function prepareVideo(original: File, capabilities: VideoCapabilities): Promise<PreparedVideo> {
  if (!capabilities.acceptedTypes.includes(original.type))
    return { ok: false, message: `${original.name} : format non reconnu. Envoyez une vidéo MP4, MOV ou WebM.` };
  const duration = (await readVideoDuration(original)) ?? (await withCutter(({ durationOf }) => durationOf(original)));
  // Une demi-seconde de tolérance : les téléphones arrondissent la durée affichée
  const shortened = duration !== null && duration > capabilities.maxDurationS + 0.5;
  // Découpe impossible dans ce navigateur : la vidéo part entière, la conversion la coupe (ADR 0026)
  const file = shortened ? ((await withCutter(({ cutToFirstSeconds }) => cutToFirstSeconds(original, capabilities.maxDurationS))) ?? original) : original;
  if (file.size > capabilities.maxBytes)
    return {
      ok: false,
      message: `${file.name} : vidéo trop lourde (${Math.round(capabilities.maxBytes / 1_048_576)} Mo au plus). Raccourcissez-la.`,
    };
  return { ok: true, file, shortened };
}

/** Bibliothèque chargée seulement pour une vidéo trop longue, ou que le navigateur ne sait pas lire. */
async function withCutter<T>(run: (cutter: typeof import("@/lib/video-cut")) => Promise<T | null>): Promise<T | null> {
  try {
    return await run(await import("@/lib/video-cut"));
  } catch {
    return null;
  }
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
  options: {
    body?: string | null;
    key: string;
    onProgress?: (ratio: number) => void;
    signal?: AbortSignal;
    /** Vidéo déjà déposée lors d'une visite précédente. */
    uploadId?: string;
    onDeposited?: (uploadId: string) => void;
  },
): Promise<{ ok: true; result: T } | ActionFailure> {
  let uploadId = options.uploadId ?? deposited.get(options.key);
  if (!uploadId) {
    const prepared = await prepareVideoUpload(target, { name: file.name, type: file.type, size: file.size });
    if (!prepared.ok) return { ...prepared, message: `${file.name} : ${prepared.message}` };
    const sent = await putVideo(prepared.uploadUrl, file, options.onProgress ?? (() => undefined), options.signal);
    if (!sent)
      return {
        ok: false,
        kind: "unavailable",
        message: `${file.name} n'a pas pu être envoyée. Vérifiez la connexion, puis réessayez.`,
      };
    uploadId = prepared.uploadId;
    deposited.set(options.key, uploadId);
    options.onDeposited?.(uploadId);
  }
  options.onProgress?.(1);
  const completed = await completeVideoUpload<T>(target, uploadId, options.body ?? null, options.key);
  // Réussite, ou refus définitif (vidéo absente, déjà reçue, limite) : le prochain essai repart de zéro.
  // Panne passagère ou session perdue : la vidéo déposée est gardée pour le nouvel essai.
  if (completed.ok || completed.kind === "conflict" || completed.kind === "rejected") deposited.delete(options.key);
  return completed;
}
