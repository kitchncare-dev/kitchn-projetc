/** Lien de lecture temporaire vers un fichier du stockage. */
export interface SignedUrl {
  url: string;
  expiresAt: Date;
}

/** Durée de validité des liens de téléchargement (ADR 0008). */
export const SIGNED_URL_TTL_MS = 5 * 60 * 1000;

/**
 * Stockage des fichiers (ADR 0008) : Cloud Storage sur Cloud Run, mémoire en local et en test.
 * Ajout seul : on ne supprime ni ne remplace un objet (noms aléatoires).
 */
export abstract class FileStorage {
  /** Enregistre un nouvel objet ; échoue s'il existe déjà. */
  abstract save(key: string, data: Buffer, contentType: string): Promise<void>;

  /** Lien de lecture valable quelques minutes, avec le nom de téléchargement proposé au navigateur. */
  abstract signedReadUrl(
    key: string,
    options: { fileName: string; contentType: string },
  ): Promise<SignedUrl>;
}

/** En-tête Content-Disposition « inline » avec un nom de fichier encodé (RFC 6266 / 5987). */
export function contentDisposition(fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7e]/g, '_');
  return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
