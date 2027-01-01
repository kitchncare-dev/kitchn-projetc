import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { errorText, log } from './log.js';
import type { ImageType } from './model.js';
import { readFields } from './plate-rules.js';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export interface PlateTextReader {
  read(image: Buffer, type: ImageType): Promise<string[]>;
}

function reply(res: ServerResponse, status: number, body: object): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** Type réel, d'après les premiers octets : l'API n'envoie que ces trois-là. */
function imageType(data: Buffer): ImageType | null {
  if (data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff]))) return 'image/jpeg';
  if (data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47]))) return 'image/png';
  if (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP') return 'image/webp';
  return null;
}

/** Corps de la requête, ou null s'il dépasse la limite. */
async function readBody(req: IncomingMessage): Promise<Buffer | null> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size <= MAX_IMAGE_BYTES) chunks.push(chunk);
  }
  return size <= MAX_IMAGE_BYTES ? Buffer.concat(chunks) : null;
}

/**
 * `POST /read` (octets de l'image) → lignes lues et champs. L'accès est contrôlé par Cloud Run (service privé,
 * roles/run.invoker). Ni l'image ni le texte lu ne sont gardés ou journalisés.
 */
export function buildServer(model: PlateTextReader): Server {
  return createServer((req, res) => {
    void (async () => {
      if (req.method === 'GET' && req.url === '/health') return reply(res, 200, { status: 'OK' });
      if (req.method !== 'POST' || req.url !== '/read') return reply(res, 404, { code: 'not_found' });
      const started = Date.now();
      try {
        const image = await readBody(req);
        const type = image && imageType(image);
        if (!image || !type) return reply(res, 400, { code: 'invalid_image' });
        const lines = await model.read(image, type);
        const fields = readFields(lines);
        const found = Object.values(fields).filter((value) => value !== null).length;
        log('INFO', `plate_read lines=${lines.length} fields=${found} bytes=${image.length} ms=${Date.now() - started}`);
        return reply(res, 200, { lines, ...fields });
      } catch (error) {
        log('ERROR', `plate_read_failed : ${errorText(error)}`);
        return reply(res, 503, { code: 'read_failed' });
      }
    })();
  });
}
