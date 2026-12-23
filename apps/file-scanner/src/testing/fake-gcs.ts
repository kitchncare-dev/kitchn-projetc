import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';

/** Faux Cloud Storage en mémoire (les appels de GcsStorage seulement), pour les tests. */
export class FakeGcs {
  readonly objects = new Map<string, { data: Buffer; generation: number; updated: string }>();
  origin = '';
  private generation = 0;
  private readonly server: Server;

  constructor() {
    this.server = createServer((req, res) => {
      void (async () => {
        const chunks: Buffer[] = [];
        for await (const chunk of req) chunks.push(chunk as Buffer);
        const url = new URL(req.url ?? '', 'http://gcs');
        if (req.headers.authorization !== 'Bearer jeton') return res.writeHead(401).end();
        if (req.method === 'POST') {
          this.put(url.searchParams.get('name') ?? '', Buffer.concat(chunks));
          return res.writeHead(200).end('{}');
        }
        const name = decodeURIComponent(/\/o\/(.+)$/.exec(url.pathname)?.[1] ?? '');
        if (!name) {
          const items = [...this.objects].map(([key, o]) => ({ name: key, generation: String(o.generation), updated: o.updated }));
          return res.writeHead(200).end(JSON.stringify(items.length ? { items } : {}));
        }
        const object = this.objects.get(name);
        if (!object) return res.writeHead(404).end();
        if (req.method === 'DELETE') {
          this.objects.delete(name);
          return res.writeHead(204).end();
        }
        return res.writeHead(200).end(object.data);
      })();
    });
  }

  put(name: string, data: Buffer | string, updated = new Date().toISOString()): void {
    this.generation += 1;
    this.objects.set(name, { data: Buffer.from(data), generation: this.generation, updated });
  }

  async start(): Promise<void> {
    await new Promise<void>((resolve) => this.server.listen(0, '127.0.0.1', resolve));
    this.origin = `http://127.0.0.1:${(this.server.address() as AddressInfo).port}`;
  }

  stop(): void {
    this.server.closeAllConnections();
    this.server.close();
  }
}
