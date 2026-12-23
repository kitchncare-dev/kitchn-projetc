import { createReadStream, createWriteStream } from 'node:fs';
import { stat } from 'node:fs/promises';
import { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';

export interface StoredObject {
  name: string;
  /** Change à chaque écriture de l'objet. */
  generation: string;
  updated: string;
}

/** Lecture et écriture d'un bucket Cloud Storage. */
export interface Storage {
  list(): Promise<StoredObject[]>;
  /** Contenu entier ; null si l'objet n'existe pas. Refuse au-delà de `maxBytes`. */
  read(name: string, maxBytes: number): Promise<Buffer | null>;
  downloadTo(name: string, path: string): Promise<void>;
  uploadFrom(name: string, path: string): Promise<void>;
  delete(name: string): Promise<void>;
}

const METADATA_TOKEN = 'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/token';

/** Jeton du compte de service, donné par Cloud Run et gardé jusqu'à une minute avant son expiration. */
export function metadataToken(): () => Promise<string> {
  let cached: { token: string; until: number } | null = null;
  return async () => {
    if (cached && Date.now() < cached.until) return cached.token;
    const response = await fetch(METADATA_TOKEN, { headers: { 'Metadata-Flavor': 'Google' } });
    if (!response.ok) throw new Error(`Jeton du compte de service refusé (${response.status})`);
    const body = (await response.json()) as { access_token: string; expires_in: number };
    cached = { token: body.access_token, until: Date.now() + (body.expires_in - 60) * 1000 };
    return cached.token;
  };
}

/** API JSON de Cloud Storage, sans bibliothèque : cinq appels suffisent. */
export class GcsStorage implements Storage {
  constructor(
    private readonly bucket: string,
    private readonly token: () => Promise<string>,
    private readonly origin = 'https://storage.googleapis.com',
  ) {}

  async list(): Promise<StoredObject[]> {
    const response = await this.call('GET', `/storage/v1/b/${this.bucket}/o?fields=items(name,generation,updated)`);
    return ((await response.json()) as { items?: StoredObject[] }).items ?? [];
  }

  async read(name: string, maxBytes: number): Promise<Buffer | null> {
    const response = await this.call('GET', `${this.object(name)}?alt=media`, { allow404: true });
    if (response.status === 404) {
      await response.body?.cancel();
      return null;
    }
    const chunks: Uint8Array[] = [];
    let size = 0;
    for await (const chunk of response.body ?? []) {
      size += chunk.length;
      if (size > maxBytes) throw new Error('Fichier trop volumineux');
      chunks.push(chunk);
    }
    return Buffer.concat(chunks);
  }

  async downloadTo(name: string, path: string): Promise<void> {
    const response = await this.call('GET', `${this.object(name)}?alt=media`);
    if (!response.body) throw new Error(`Objet vide : ${name}`);
    await pipeline(response.body, createWriteStream(path));
  }

  async uploadFrom(name: string, path: string): Promise<void> {
    const { size } = await stat(path);
    const response = await this.call(
      'POST',
      `/upload/storage/v1/b/${this.bucket}/o?uploadType=media&name=${encodeURIComponent(name)}`,
      {
        body: Readable.toWeb(createReadStream(path)) as ReadableStream,
        headers: { 'content-type': 'application/octet-stream', 'content-length': String(size) },
      },
    );
    await response.body?.cancel();
  }

  async delete(name: string): Promise<void> {
    const response = await this.call('DELETE', this.object(name), { allow404: true });
    await response.body?.cancel();
  }

  private object(name: string): string {
    return `/storage/v1/b/${this.bucket}/o/${encodeURIComponent(name)}`;
  }

  private async call(
    method: string,
    path: string,
    options: { allow404?: boolean; body?: ReadableStream; headers?: Record<string, string> } = {},
  ): Promise<Response> {
    const response = await fetch(`${this.origin}${path}`, {
      method,
      headers: { ...options.headers, authorization: `Bearer ${await this.token()}` },
      // `duplex` : exigé par fetch pour un corps envoyé en flux
      ...(options.body ? { body: options.body, duplex: 'half' } : {}),
      signal: AbortSignal.timeout(120_000),
    });
    if (response.ok || (options.allow404 && response.status === 404)) return response;
    await response.body?.cancel();
    throw new Error(`Cloud Storage ${method} : ${response.status}`);
  }
}
