/** Lien de lecture temporaire vers un fichier du stockage. */
export interface SignedUrl {
  url: string;
  expiresAt: Date;
}

/** Durée de validité des liens de téléchargement (ADR 0008). */
export const SIGNED_URL_TTL_MS = 5 * 60 * 1000;
/** Lien d'une vidéo (ADR 0026) : la balise <video> réutilise l'adresse pour chaque déplacement dans la lecture. */
export const VIDEO_SIGNED_URL_TTL_MS = 60 * 60 * 1000;

/**
 * Stockage des fichiers (ADR 0008) : Cloud Storage sur Cloud Run, mémoire en local et en test.
 * Ajout seul : on ne remplace jamais un objet (noms aléatoires). Seule exception, l'effacement des médias
 * d'intervention à l'échéance de leur rétention (ADR 0025), limité par IAM au préfixe `ephemeral/`.
 */
export abstract class FileStorage {
  /** Enregistre un nouvel objet ; échoue s'il existe déjà. */
  abstract save(key: string, data: Buffer, contentType: string): Promise<void>;

  /** Lien de lecture valable quelques minutes, avec le nom de téléchargement proposé au navigateur. */
  abstract signedReadUrl(
    key: string,
    options: { fileName: string; contentType: string; ttlMs?: number },
  ): Promise<SignedUrl>;

  /**
   * Dépose un fichier local produit par le job vidéo (ADR 0026). Remplacement permis : une conversion reprise après
   * une coupure réécrit la même clé.
   */
  abstract saveFromPath(
    key: string,
    path: string,
    contentType: string,
  ): Promise<void>;

  /** Efface un objet (rétention, ADR 0025) ; un objet déjà absent n'est pas une erreur. */
  abstract delete(key: string): Promise<void>;
}

/** Préfixe des médias d'intervention, seuls effaçables (ADR 0025, condition IAM sur ce préfixe). */
export const EPHEMERAL_PREFIX = 'ephemeral/';

/** En-tête Content-Disposition « inline » avec un nom de fichier encodé (RFC 6266 / 5987). */
export function contentDisposition(fileName: string): string {
  const fallback = fileName.replace(/[^\x20-\x7e]/g, '_');
  return `inline; filename="${fallback}"; filename*=UTF-8''${encodeURIComponent(fileName)}`;
}
