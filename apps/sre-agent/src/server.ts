import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';

import { handlePushMessage, type AlertHandlerDeps } from './ingestion/alert-handler.js';
import type { PushVerifier } from './ingestion/push-auth.js';

// Serveur HTTP minimal (pas de cadriciel) :
//   GET  /health          {"status":"OK"} (sonde de démarrage de Cloud Run)
//   POST /pubsub/alerts   messages poussés par l'abonnement sre-agent-sub (jeton OIDC obligatoire)

const MAX_BODY_BYTES = 256 * 1024;

export interface ServerDeps extends AlertHandlerDeps {
  verifier: PushVerifier;
}

export function buildServer(deps: ServerDeps): Server {
  return createServer((req, res) => {
    route(req, res, deps).catch((error: unknown) => {
      deps.logger.log('ERROR', 'request_failed', { error: error instanceof Error ? error.message : 'unknown' });
      if (!res.headersSent) send(res, 500);
    });
  });
}

async function route(req: IncomingMessage, res: ServerResponse, deps: ServerDeps): Promise<void> {
  const path = (req.url ?? '/').split('?')[0];

  if (req.method === 'GET' && path === '/health') {
    send(res, 200, { status: 'OK' });
    return;
  }

  if (req.method === 'POST' && path === '/pubsub/alerts') {
    if (!(await deps.verifier.verify(req.headers.authorization))) {
      deps.logger.log('WARNING', 'push_unauthorized', {});
      send(res, 401);
      return;
    }
    const body = await readJson(req);
    if (body === undefined) {
      // Corps illisible ou trop gros : accusé (204), jamais rejoué
      deps.logger.log('WARNING', 'message_invalid', { messageId: null, reason: 'body' });
      send(res, 204);
      return;
    }
    const outcome = await handlePushMessage(body, deps);
    send(res, outcome === 'ack' ? 204 : 503);
    return;
  }

  send(res, 404);
}

function send(res: ServerResponse, status: number, body?: unknown): void {
  if (body === undefined) {
    res.writeHead(status).end();
    return;
  }
  res.writeHead(status, { 'content-type': 'application/json' }).end(JSON.stringify(body));
}

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const buffer = chunk as Buffer;
    size += buffer.length;
    if (size > MAX_BODY_BYTES) return undefined;
    chunks.push(buffer);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
  } catch {
    return undefined;
  }
}
