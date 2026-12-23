import { mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { vi } from 'vitest';
import { MARKER, Signatures } from './signatures.js';
import { GcsStorage } from './storage.js';
import { FakeGcs } from './testing/fake-gcs.js';

describe('Copie des signatures', () => {
  const gcs = new FakeGcs();
  let dir: string;
  let storage: GcsStorage;
  const output = vi.spyOn(process.stdout, 'write').mockReturnValue(true);
  const logged = () => output.mock.calls.map(([line]) => String(line)).join('');

  beforeAll(() => gcs.start());
  afterAll(() => gcs.stop());
  beforeEach(async () => {
    gcs.objects.clear();
    output.mockClear();
    dir = await mkdtemp(join(tmpdir(), 'signatures-'));
    storage = new GcsStorage('signatures', () => Promise.resolve('jeton'), gcs.origin);
  });
  afterEach(() => rm(dir, { recursive: true }));

  it('refuse de démarrer sans signature, au lieu de tout déclarer sain', async () => {
    await expect(new Signatures(storage, dir).pull()).rejects.toThrow('Aucune signature');
  });

  it('copie le bucket, retire les fichiers disparus, et ne recharge que si la copie a changé', async () => {
    gcs.put('main.cvd', 'principale');
    gcs.put('daily.cvd', 'jour 1');
    gcs.put('../evasion', 'x');
    gcs.put(MARKER, '');
    const signatures = new Signatures(storage, dir);
    expect(await signatures.pull()).toBe(true);
    expect((await readdir(dir)).sort()).toEqual(['daily.cvd', 'main.cvd']);
    expect(await signatures.pull()).toBe(false);

    gcs.objects.delete('daily.cvd');
    gcs.put('daily.cld', 'jour 2');
    gcs.put(MARKER, '');
    expect(await signatures.pull()).toBe(true);
    expect((await readdir(dir)).sort()).toEqual(['daily.cld', 'main.cvd']);
  });

  it('vérifie au plus une fois par heure et garde ses signatures si le bucket ne répond pas', async () => {
    let now = Date.now();
    gcs.put('main.cvd', 'principale');
    gcs.put(MARKER, '');
    const signatures = new Signatures(storage, dir, () => now);
    await signatures.pull();
    const reload = vi.fn().mockResolvedValue(undefined);
    gcs.put(MARKER, '');
    await signatures.refresh(reload);
    expect(reload).not.toHaveBeenCalled();
    now += 61 * 60 * 1000;
    await signatures.refresh(reload);
    expect(reload).toHaveBeenCalledTimes(1);

    now += 61 * 60 * 1000;
    gcs.objects.clear();
    await signatures.refresh(reload);
    expect(logged()).toContain('clamav_signatures_refresh_failed');
    expect(await readdir(dir)).toEqual(['main.cvd']);
  });

  it('signale une copie de plus de 48 heures', async () => {
    gcs.put('main.cvd', 'principale');
    gcs.put(MARKER, '', new Date(Date.now() - 49 * 3_600_000).toISOString());
    await new Signatures(storage, dir).pull();
    expect(logged()).toMatch(/"severity":"ERROR".*clamav_signatures_stale/);
  });

  it('met à jour le bucket : envoie ce qui a changé, retire l’ancien, date en dernier', async () => {
    gcs.put('main.cvd', 'principale');
    gcs.put('daily.cvd', 'jour 1');
    const mainGeneration = gcs.objects.get('main.cvd')?.generation;
    await new Signatures(storage, dir).update(async () => {
      expect(await readFile(join(dir, 'daily.cvd'), 'utf8')).toBe('jour 1');
      await rm(join(dir, 'daily.cvd'));
      await writeFile(join(dir, 'daily.cld'), 'jour 2');
    });
    expect([...gcs.objects.keys()].sort()).toEqual(['daily.cld', MARKER, 'main.cvd']);
    expect(gcs.objects.get('main.cvd')?.generation).toBe(mainGeneration);
    expect(gcs.objects.get('daily.cld')?.data.toString()).toBe('jour 2');
  });

  it('ne date pas une mise à jour en échec ou vide', async () => {
    const signatures = new Signatures(storage, dir);
    await expect(signatures.update(() => Promise.reject(new Error('freshclam : code 17')))).rejects.toThrow('17');
    await expect(signatures.update(() => Promise.resolve())).rejects.toThrow('aucune signature');
    expect(gcs.objects.size).toBe(0);
  });
});
