import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { errorText, log } from './log.js';
import { readDetails } from './plate-details.js';
import { readFields } from './plate-rules.js';

export const MAX_IMAGE_BYTES = 10 * 1024 * 1024;

export interface PlateTextReader {
  read(image: Buffer): Promise<string[]>;
}

function reply(res: ServerResponse, status: number, body: object): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

/** D'après les premiers octets : l'API n'envoie que du JPEG, du PNG ou du WebP. */
function isImage(data: Buffer): boolean {
  return (
    data.subarray(0, 3).equals(Buffer.from([0xff, 0xd8, 0xff])) ||
    data.subarray(0, 4).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47])) ||
    (data.toString('latin1', 0, 4) === 'RIFF' && data.toString('latin1', 8, 12) === 'WEBP')
  );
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
 * `POST /read` (octets de l'image) → lignes lues, champs et autres informations. L'accès est contrôlé par Cloud Run (service
 * privé, roles/run.invoker). L'image n'est ni gardée, ni journalisée ; le texte lu ne va au journal qu'avec `logText`,
 * réservé à dev pour comprendre une plaque mal lue.
 */
export function buildServer(model: PlateTextReader, { logText = false } = {}): Server {
  return createServer((req, res) => {
    void (async () => {
      if (req.method === 'GET' && req.url === '/health') return reply(res, 200, { status: 'OK' });
      if (req.method !== 'POST' || req.url !== '/read') return reply(res, 404, { code: 'not_found' });
      const started = Date.now();
      try {
        const image = await readBody(req);
        if (!image || !isImage(image)) return reply(res, 400, { code: 'invalid_image' });
        const lines = await model.read(image);
        const fields = readFields(lines);
        const found = Object.values(fields).filter((value) => value !== null).length;
        const details = readDetails(lines, fields.power_kw);
        const size = `lines=${lines.length} fields=${found} details=${details.length} bytes=${image.length}`;
        log('INFO', `plate_read ${size} ms=${Date.now() - started}`);
        if (logText) log('INFO', `plate_text ${JSON.stringify({ lines, ...fields, details })}`);
        return reply(res, 200, { lines, ...fields, details });
      } catch (error) {
        log('ERROR', `plate_read_failed : ${errorText(error)}`);
        return reply(res, 503, { code: 'read_failed' });
      }
    })();
  });
}
