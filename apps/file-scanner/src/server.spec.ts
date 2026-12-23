import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { vi } from 'vitest';
import { parseAnswer } from './clamd.js';
import { buildServer, type Scanner } from './server.js';
import { GcsStorage } from './storage.js';
import { FakeGcs } from './testing/fake-gcs.js';

const ID = '3f2a1b4c-1111-4222-8333-444455556666';
const KEY = `org/${ID}/${ID}`;

describe('Réponse de ClamAV', () => {
  it('ne vaut « sain » que si elle est exacte', () => {
    expect(parseAnswer('stream: OK')).toEqual({ status: 'CLEAN' });
    expect(parseAnswer('stream: Eicar-Test-Signature FOUND')).toEqual({ status: 'INFECTED', signature: 'Eicar-Test-Signature' });
    for (const answer of [
      '',
      'OK',
      'stream: Can\u2019t allocate memory ERROR',
      'INSTREAM size limit exceeded. ERROR',
      'stream: Heuristics.Limits.Exceeded.MaxScanTime FOUND',
    ])
      expect(() => parseAnswer(answer)).toThrow('Analyse non aboutie');
  });
});

describe('Service d’analyse', () => {
  const scanner = { read: vi.fn<Scanner['read']>(), scan: vi.fn<Scanner['scan']>() };
  let server: Server;
  let origin: string;
  const post = (body: string) => fetch(`${origin}/scan`, { method: 'POST', body });

  beforeAll(async () => {
    vi.spyOn(process.stdout, 'write').mockReturnValue(true);
    server = buildServer(scanner);
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
    origin = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(() => {
    server.closeAllConnections();
    server.close();
  });
  beforeEach(() => {
    scanner.read.mockReset().mockResolvedValue(Buffer.from('%PDF-'));
    scanner.scan.mockReset().mockResolvedValue({ status: 'CLEAN' });
  });

  it('rend le verdict du fichier demandé', async () => {
    const response = await post(JSON.stringify({ key: `ephemeral/${KEY}` }));
    expect([response.status, await response.json()]).toEqual([200, { status: 'CLEAN' }]);
    expect(scanner.read).toHaveBeenCalledWith(`ephemeral/${KEY}`);
  });

  it('refuse toute autre clé, sans lire le bucket', async () => {
    const keys = ['', '../secret', `${KEY}/x`, `x${KEY}`, `org/${ID}/../${ID}`, 42, null];
    for (const body of ['', 'null', '{', 'x'.repeat(5_000), ...keys.map((key) => JSON.stringify({ key }))])
      expect((await post(body)).status).toBe(400);
    expect(scanner.read).not.toHaveBeenCalled();
  });

  it('répond en erreur, jamais « sain », si le fichier manque ou si l’analyse échoue', async () => {
    scanner.read.mockResolvedValueOnce(null);
    expect((await post(JSON.stringify({ key: KEY }))).status).toBe(404);
    scanner.scan.mockRejectedValueOnce(new Error('clamd arrêté'));
    expect((await post(JSON.stringify({ key: KEY }))).status).toBe(503);
  });

  it('lit un objet, signale son absence et refuse au-delà de la taille permise', async () => {
    const gcs = new FakeGcs();
    await gcs.start();
    try {
      const storage = new GcsStorage('files', () => Promise.resolve('jeton'), gcs.origin);
      gcs.put(KEY, 'contenu');
      expect((await storage.read(KEY, 100))?.toString()).toBe('contenu');
      expect(await storage.read(`${KEY}0`, 100)).toBeNull();
      await expect(storage.read(KEY, 3)).rejects.toThrow('trop volumineux');
      await expect(new GcsStorage('files', () => Promise.resolve('autre'), gcs.origin).read(KEY, 100)).rejects.toThrow('401');
    } finally {
      gcs.stop();
    }
  });
});
