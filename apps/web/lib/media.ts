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
}

export const EXPIRED_MEDIA_MESSAGE = "Média effacé 7 jours après la clôture de la demande.";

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
