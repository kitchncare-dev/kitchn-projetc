import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { vi } from 'vitest';
import { buildServer, MAX_IMAGE_BYTES, type PlateTextReader } from './server.js';

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3]);

async function listen(server: Server): Promise<string> {
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}
function close(server: Server): void {
  server.closeAllConnections();
  server.close();
}

describe('Service de lecture', () => {
  const model = { read: vi.fn<PlateTextReader['read']>() };
  const written: string[] = [];
  let server: Server;
  let origin: string;
  const post = (body: Buffer | string) => fetch(`${origin}/read`, { method: 'POST', body: new Uint8Array(Buffer.from(body)) });

  beforeAll(async () => {
    vi.spyOn(process.stdout, 'write').mockImplementation((chunk) => written.push(String(chunk)) > 0);
    server = buildServer(model);
    origin = await listen(server);
  });
  afterAll(() => close(server));
  beforeEach(() => {
    written.length = 0;
    model.read.mockReset().mockResolvedValue(['HOSHIZAKI', 'Mod. IM-45', 'S/N F02317K', '1,2 kW 230V']);
  });

  it('rend les lignes et les champs, sans rien écrire de la plaque au journal', async () => {
    const response = await post(JPEG);
    expect([response.status, await response.json()]).toEqual([
      200,
      { lines: ['HOSHIZAKI', 'Mod. IM-45', 'S/N F02317K', '1,2 kW 230V'], model: 'IM-45', serial_number: 'F02317K', power_kw: 1.2, details: [{ label: 'Tension', value: '230 V' }] },
    ]);
    expect(model.read).toHaveBeenCalledWith(JPEG);
    expect(written.join('')).toContain('lines=4 fields=3 details=1');
    expect(written.join('')).not.toMatch(/HOSHIZAKI|F02317K|IM-45/);
  });

  it('refuse ce qui n’est pas une image, ou trop gros, sans appeler le modèle', async () => {
    for (const body of ['', 'texte', '%PDF-1.4', Buffer.concat([JPEG, Buffer.alloc(MAX_IMAGE_BYTES)])])
      expect((await post(body)).status).toBe(400);
    expect((await fetch(`${origin}/read`)).status).toBe(404);
    expect(model.read).not.toHaveBeenCalled();
  });

  it('n’écrit le texte lu au journal que si on le demande', async () => {
    const verbose = buildServer(model, { logText: true });
    try {
      await fetch(`${await listen(verbose)}/read`, { method: 'POST', body: new Uint8Array(JPEG) });
      expect(written.join('')).toContain('F02317K');
    } finally {
      close(verbose);
    }
  });

  it('répond en erreur si le modèle échoue', async () => {
    model.read.mockRejectedValueOnce(new Error('arrêté'));
    expect((await post(JPEG)).status).toBe(503);
  });
});
