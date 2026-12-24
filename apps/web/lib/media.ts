// Pièces jointes affichées dans le lecteur de médias (components/media) : description simple, construite côté
// serveur ou client, sans fonction, pour pouvoir passer d'un composant serveur au lecteur.

export type MediaKind = "image" | "video" | "pdf" | "other";

export interface MediaItem {
  /** Adresse du BFF (même origine) qui relaie le fichier. */
  src: string;
  kind: MediaKind;
  name: string;
  /** Texte alternatif d'une image. */
  alt?: string;
  /** Effacé 7 jours après la clôture de la demande (rétention, ADR 0025) : affiché comme tel, jamais demandé. */
  expired?: boolean;
  /** Vidéo pas encore lisible (ADR 0026) : en conversion, ou source illisible. Affichée comme telle, jamais demandée. */
  state?: "processing" | "failed";
  /** Image d'aperçu d'une vidéo (adresse du BFF). */
  poster?: string;
  /** Durée d'une vidéo, en millisecondes. */
  durationMs?: number;
}

export const EXPIRED_MEDIA_MESSAGE = "Média effacé 7 jours après la clôture de la demande.";
export const PROCESSING_VIDEO_MESSAGE = "Vidéo en préparation : elle sera lisible dans quelques minutes.";
export const FAILED_VIDEO_MESSAGE = "Cette vidéo n’a pas pu être lue. Envoyez-la de nouveau, ou une autre.";

/** Média stocké tel que l'API le décrit (pièce jointe, photo ou vidéo d'un message). */
export interface StoredMedia {
  original_name: string;
  mime_type: string;
  expired: boolean;
  status?: string;
  duration_ms?: number | null;
  has_poster?: boolean;
}

/**
 * Description d'un média stocké pour le lecteur. `src` : route du BFF qui le relaie. Une vidéo prête est lue par
 * redirection vers le stockage (`?video=1`), son aperçu relayé (`?variant=poster`).
 */
export function storedMediaItem(src: string, file: StoredMedia, name = file.original_name): MediaItem {
  const kind = mediaKind(file.mime_type);
  const state = file.status === "FAILED" ? "failed" : file.status && file.status !== "READY" ? "processing" : undefined;
  if (kind !== "video" || file.expired || state) return { src, kind, name, expired: file.expired, state };
  return {
    src: `${src}?video=1`,
    kind,
    name,
    poster: file.has_poster ? `${src}?variant=poster` : undefined,
    durationMs: file.duration_ms ?? undefined,
  };
}

/** Média visible dans le lecteur : ni effacé, ni vidéo en préparation ou illisible. */
export const isViewable = (item: MediaItem) => !item.expired && !item.state;

/** « 0:32 » */
export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  return `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
}

/**
 * Nature d'un fichier d'après son type MIME. HEIC/HEIF comptent comme des images : Safari les affiche ; ailleurs,
 * l'échec d'affichage propose d'ouvrir le fichier.
 */
export function mediaKind(mimeType: string): MediaKind {
  if (mimeType === "application/pdf") return "pdf";
  if (mimeType.startsWith("video/")) return "video";
  if (mimeType.startsWith("image/")) return "image";
  return "other";
}
