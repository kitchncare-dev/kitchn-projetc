import { Storage, type Bucket } from '@google-cloud/storage';
import { writeFile } from 'node:fs/promises';

/**
 * Bucket des sources vidéo (ADR 0026) : le navigateur y envoie le fichier du téléphone, directement, par une
 * session de dépôt reprenable ouverte par l'API ; le job de conversion le lit. Tout objet est effacé par le cycle
 * de vie du bucket au bout de 2 jours : ni l'API ni le job n'effacent rien ici.
 */
export abstract class VideoSourceStorage {
  /**
   * Ouvre une session de dépôt pour cette clé : l'adresse rendue vaut autorisation d'écrire cet objet seulement
   * (7 jours au plus). C'est un secret : jamais journalisée.
   */
  abstract createUploadSession(
    key: string,
    options: { contentType: string; origin: string | null },
  ): Promise<string>;

  /** Taille de l'objet reçu, ou null s'il n'existe pas (envoi pas terminé). */
  abstract size(key: string): Promise<number | null>;

  /** Copie l'objet dans un fichier local (job de conversion). */
  abstract download(key: string, path: string): Promise<void>;
}

export class GcsVideoSourceStorage extends VideoSourceStorage {
  private readonly bucket: Bucket;

  constructor(bucketName: string, storage: Storage = new Storage()) {
    super();
    this.bucket = storage.bucket(bucketName);
  }

  async createUploadSession(
    key: string,
    options: { contentType: string; origin: string | null },
  ): Promise<string> {
    const [url] = await this.bucket.file(key).createResumableUpload({
      origin: options.origin ?? undefined,
      metadata: { contentType: options.contentType },
      // Une seule source par clé : la session ne remplace jamais un objet déjà reçu
      preconditionOpts: { ifGenerationMatch: 0 },
    });
    return url;
  }

  async size(key: string): Promise<number | null> {
    const file = this.bucket.file(key);
    const [exists] = await file.exists();
    if (!exists) return null;
    const [metadata] = await file.getMetadata();
    return Number(metadata.size ?? 0);
  }

  async download(key: string, path: string): Promise<void> {
    await this.bucket.file(key).download({ destination: path });
  }
}

/** Sources en mémoire (local, tests, CI) : le test « envoie » avec `put`. */
export class MemoryVideoSourceStorage extends VideoSourceStorage {
  private readonly objects = new Map<string, Buffer>();

  createUploadSession(key: string): Promise<string> {
    return Promise.resolve(`memory://uploads/${key}`);
  }

  size(key: string): Promise<number | null> {
    return Promise.resolve(this.objects.get(key)?.length ?? null);
  }

  async download(key: string, path: string): Promise<void> {
    const data = this.objects.get(key);
    if (!data) throw new Error(`Source absente : ${key}`);
    await writeFile(path, data);
  }

  /** Simule l'envoi du navigateur (tests). */
  put(key: string, data: Buffer): void {
    this.objects.set(key, Buffer.from(data));
  }
}
