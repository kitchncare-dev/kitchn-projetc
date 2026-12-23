import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { Verdict } from './clamd.js';
import { errorText, log } from './log.js';

/** Clés écrites par l'API (ADR 0008 et 0025), et rien d'autre. */
const UUID = '[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}';
export const STORAGE_KEY = new RegExp(`^(?:ephemeral/)?org/${UUID}/${UUID}$`);
export const MAX_FILE_BYTES = 10 * 1024 * 1024;
const MAX_BODY_BYTES = 2_000;

export interface Scanner {
  read(key: string): Promise<Buffer | null>;
  scan(data: Buffer): Promise<Verdict>;
}

function reply(res: ServerResponse, status: number, body: object): void {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(body));
}

async function requestedKey(req: IncomingMessage): Promise<string | null> {
  let body = '';
  for await (const chunk of req) {
    body += String(chunk);
    if (body.length > MAX_BODY_BYTES) return null;
  }
  try {
    const key = (JSON.parse(body) as { key?: unknown } | null)?.key;
    return typeof key === 'string' && STORAGE_KEY.test(key) ? key : null;
  } catch {
    return null;
  }
}

/** `POST /scan {key}` → verdict ; l'accès est contrôlé par Cloud Run (service privé, roles/run.invoker). */
export function buildServer(scanner: Scanner): Server {
  return createServer((req, res) => {
    void (async () => {
      if (req.method === 'GET' && req.url === '/health') return reply(res, 200, { status: 'OK' });
      if (req.method !== 'POST' || req.url !== '/scan') return reply(res, 404, { code: 'not_found' });
      const key = await requestedKey(req);
      if (!key) return reply(res, 400, { code: 'invalid_key' });
      const started = Date.now();
      try {
        const data = await scanner.read(key);
        if (!data) return reply(res, 404, { code: 'object_not_found' });
        const verdict = await scanner.scan(data);
        log(
          verdict.status === 'INFECTED' ? 'WARNING' : 'INFO',
          `scan status=${verdict.status} bytes=${data.length} ms=${Date.now() - started}`,
        );
        return reply(res, 200, verdict);
      } catch (error) {
        log('ERROR', `scan_failed : ${errorText(error)}`);
        return reply(res, 503, { code: 'scan_failed' });
      }
    })();
  });
}
