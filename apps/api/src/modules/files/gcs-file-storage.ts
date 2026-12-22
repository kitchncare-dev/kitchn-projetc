import { Storage, type Bucket } from '@google-cloud/storage';
import {
  contentDisposition,
  FileStorage,
  SIGNED_URL_TTL_MS,
  type SignedUrl,
} from './file-storage.js';

/**
 * Stockage Cloud Storage (ADR 0008), avec l'identité du compte de service de l'API (aucune clé) :
 * création seule (précondition « l'objet n'existe pas »), liens V4 signés par IAM (signBlob).
 */
export class GcsFileStorage extends FileStorage {
  private readonly bucket: Bucket;

  constructor(bucketName: string, storage: Storage = new Storage()) {
    super();
    this.bucket = storage.bucket(bucketName);
  }

  async save(key: string, data: Buffer, contentType: string): Promise<void> {
    await this.bucket.file(key).save(data, {
      contentType,
      resumable: false,
      preconditionOpts: { ifGenerationMatch: 0 },
      metadata: { cacheControl: 'private, max-age=0, no-store' },
    });
  }

  async signedReadUrl(
    key: string,
    options: { fileName: string; contentType: string; ttlMs?: number },
  ): Promise<SignedUrl> {
    const expiresAt = new Date(
      Date.now() + (options.ttlMs ?? SIGNED_URL_TTL_MS),
    );
    const [url] = await this.bucket.file(key).getSignedUrl({
      version: 'v4',
      action: 'read',
      expires: expiresAt,
      responseDisposition: contentDisposition(options.fileName),
      responseType: options.contentType,
    });
    return { url, expiresAt };
  }

  async saveFromPath(
    key: string,
    path: string,
    contentType: string,
  ): Promise<void> {
    await this.bucket.upload(path, {
      destination: key,
      contentType,
      resumable: true,
      metadata: { cacheControl: 'private, max-age=0, no-store' },
    });
  }

  async delete(key: string): Promise<void> {
    await this.bucket.file(key).delete({ ignoreNotFound: true });
  }
}
