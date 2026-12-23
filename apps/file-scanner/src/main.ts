import { spawn } from 'node:child_process';
import { mkdir } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { Clamd } from './clamd.js';
import { errorText, log } from './log.js';
import { buildServer, MAX_FILE_BYTES } from './server.js';
import { runFreshclam, Signatures } from './signatures.js';
import { GcsStorage, metadataToken } from './storage.js';

/** Cloud Run laisse 4 minutes à une instance pour ouvrir son port. */
const START_TIMEOUT_MS = 230_000;

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} est obligatoire (ADR 0028)`);
  return value;
}

/**
 * Même image, deux rôles : le service `file-scanner`, et le job planifié `file-scanner-signatures`
 * (APP_PROCESS=signatures), qui met à jour la copie des signatures.
 */
async function main(): Promise<void> {
  const token = metadataToken();
  const databaseDir = process.env.CLAMAV_DATABASE_DIR ?? '/tmp/clamav-db';
  const configDir = process.env.CLAMAV_CONFIG_DIR ?? '/app/clamav';
  await mkdir(databaseDir, { recursive: true });
  const signatures = new Signatures(new GcsStorage(required('SIGNATURES_BUCKET'), token), databaseDir);

  if (process.env.APP_PROCESS === 'signatures') {
    await signatures.update(() => runFreshclam(`${configDir}/freshclam.conf`, databaseDir));
    return;
  }

  const files = new GcsStorage(required('FILES_BUCKET'), token);
  const started = Date.now();
  await signatures.pull();
  const daemon = spawn('clamd', ['--foreground', `--config-file=${configDir}/clamd.conf`], { stdio: 'inherit' });
  daemon.on('error', (error) => stop(`clamd : ${error.message}`));
  daemon.on('exit', (code) => stop(`clamd arrêté (code ${code})`));
  const clamd = new Clamd('/tmp/clamd.sock');
  while (!(await clamd.ping())) {
    if (Date.now() - started > START_TIMEOUT_MS) throw new Error('clamd ne démarre pas');
    await sleep(500);
  }

  // Le port n'ouvre qu'une fois ClamAV prêt : Cloud Run garde les requêtes en attente jusque-là
  const server = buildServer({
    read: (key) => files.read(key, MAX_FILE_BYTES),
    scan: async (data) => {
      await signatures.refresh(() => clamd.reload());
      return clamd.scan(data);
    },
  });
  server.listen(Number(process.env.PORT ?? 8080), '0.0.0.0', () =>
    log('INFO', `file-scanner prêt en ${Math.round((Date.now() - started) / 1000)} s`),
  );
  process.once('SIGTERM', () => {
    daemon.removeAllListeners('exit');
    server.close(() => daemon.kill());
  });
}

function stop(reason: string): never {
  log('ERROR', reason);
  process.exit(1);
}

await main().catch((error: unknown) => stop(errorText(error)));
