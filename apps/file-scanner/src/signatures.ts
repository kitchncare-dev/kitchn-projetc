import { spawn } from 'node:child_process';
import { readdir, rename, rm, stat, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { errorText, log } from './log.js';
import type { Storage } from './storage.js';

/** Écrit en dernier par la mise à jour : sa génération dit si la copie a changé, sa date quand elle a réussi. */
export const MARKER = 'last-update';
/** Noms de fichiers simples seulement : un objet du bucket ne peut pas écrire hors du dossier. */
const SAFE_NAME = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const STALE_AFTER_MS = 48 * 60 * 60 * 1000;
const CHECK_EVERY_MS = 60 * 60 * 1000;

const localFiles = async (dir: string): Promise<string[]> =>
  (await readdir(dir, { withFileTypes: true })).filter((entry) => entry.isFile()).map((entry) => entry.name);

/** Signatures de ClamAV sur le disque de l'instance, copiées du bucket (ADR 0028). */
export class Signatures {
  private generation: string | null = null;
  private checkedAt = 0;

  constructor(
    private readonly storage: Storage,
    private readonly dir: string,
    private readonly now: () => number = Date.now,
  ) {}

  /** Copie du bucket vers le disque si elle a changé ; renvoie vrai si le disque a été modifié. */
  async pull(): Promise<boolean> {
    const objects = (await this.storage.list()).filter((object) => SAFE_NAME.test(object.name));
    const marker = objects.find((object) => object.name === MARKER);
    if (!marker) throw new Error('Aucune signature dans le bucket : lancer la mise à jour (job file-scanner-signatures)');
    this.checkedAt = this.now();
    const age = this.now() - Date.parse(marker.updated);
    if (age > STALE_AFTER_MS)
      log('ERROR', `clamav_signatures_stale : dernière mise à jour il y a ${Math.floor(age / 3_600_000)} h`);
    if (marker.generation === this.generation) return false;
    const files = objects.filter((object) => object.name !== MARKER);
    for (const { name } of files) {
      const partial = join(this.dir, `.${name}.partial`);
      await this.storage.downloadTo(name, partial);
      await rename(partial, join(this.dir, name));
    }
    const kept = new Set(files.map((file) => file.name));
    for (const name of await localFiles(this.dir)) if (!kept.has(name)) await rm(join(this.dir, name));
    this.generation = marker.generation;
    log('INFO', `clamav_signatures_loaded files=${files.length}`);
    return true;
  }

  /** Une fois par heure au plus, avant une analyse. Un échec garde les signatures en place. */
  async refresh(reload: () => Promise<void>): Promise<void> {
    if (this.now() - this.checkedAt < CHECK_EVERY_MS) return;
    this.checkedAt = this.now();
    try {
      if (await this.pull()) await reload();
    } catch (error) {
      log('ERROR', `clamav_signatures_refresh_failed : ${errorText(error)}`);
    }
  }

  /** Job planifié : complète la copie auprès de ClamAV, puis la renvoie au bucket. */
  async update(freshclam: () => Promise<void>): Promise<void> {
    const remote = (await this.storage.list()).filter((object) => SAFE_NAME.test(object.name) && object.name !== MARKER);
    for (const { name } of remote) await this.storage.downloadTo(name, join(this.dir, name));
    const before = await this.modificationTimes();
    await freshclam();
    const after = await this.modificationTimes();
    if (![...after.keys()].some((name) => /\.c[vl]d$/.test(name))) throw new Error('freshclam n’a produit aucune signature');
    let uploaded = 0;
    for (const [name, time] of after) {
      if (!SAFE_NAME.test(name) || before.get(name) === time) continue;
      await this.storage.uploadFrom(name, join(this.dir, name));
      uploaded += 1;
    }
    for (const { name } of remote) if (!after.has(name)) await this.storage.delete(name);
    const marker = join(this.dir, `.${MARKER}`);
    await writeFile(marker, new Date(this.now()).toISOString());
    await this.storage.uploadFrom(MARKER, marker);
    await rm(marker);
    log('INFO', `clamav_signatures_updated uploaded=${uploaded}`);
  }

  private async modificationTimes(): Promise<Map<string, number>> {
    const times = new Map<string, number>();
    for (const name of await localFiles(this.dir)) times.set(name, (await stat(join(this.dir, name))).mtimeMs);
    return times;
  }
}

/** Lance freshclam ; tout code de sortie autre que 0 est une erreur. */
export function runFreshclam(configFile: string, dir: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const child = spawn('freshclam', [`--config-file=${configFile}`, `--datadir=${dir}`, '--stdout'], { stdio: 'inherit' });
    child.on('error', reject);
    child.on('exit', (code) => (code === 0 ? resolve() : reject(new Error(`freshclam : code ${code}`))));
  });
}
