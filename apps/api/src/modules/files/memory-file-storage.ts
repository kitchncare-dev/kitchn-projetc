import { readFile } from 'node:fs/promises';
import {
  FileStorage,
  SIGNED_URL_TTL_MS,
  type SignedUrl,
} from './file-storage.js';

/** Stockage en mémoire, pour le local, les tests et la CI (refusé sur Cloud Run : voir files-config.ts). */
export class MemoryFileStorage extends FileStorage {
  private readonly objects = new Map<
    string,
    { data: Buffer; contentType: string }
  >();

  save(key: string, data: Buffer, contentType: string): Promise<void> {
    if (this.objects.has(key))
      return Promise.reject(new Error(`Objet déjà présent : ${key}`));
    this.objects.set(key, { data: Buffer.from(data), contentType });
    return Promise.resolve();
  }

  async saveFromPath(
    key: string,
    path: string,
    contentType: string,
  ): Promise<void> {
    this.objects.set(key, { data: await readFile(path), contentType });
  }

  signedReadUrl(key: string, options?: { ttlMs?: number }): Promise<SignedUrl> {
    if (!this.objects.has(key))
      return Promise.reject(new Error(`Objet absent : ${key}`));
    const expiresAt = new Date(
      Date.now() + (options?.ttlMs ?? SIGNED_URL_TTL_MS),
    );
    return Promise.resolve({
      url: `memory://files/${key}?expires=${expiresAt.getTime()}`,
      expiresAt,
    });
  }

  delete(key: string): Promise<void> {
    this.objects.delete(key);
    return Promise.resolve();
  }

  /** Contenu d'un objet (tests). */
  read(key: string): Buffer | undefined {
    return this.objects.get(key)?.data;
  }
}
