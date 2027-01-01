import { spawn } from 'node:child_process';
import { availableParallelism } from 'node:os';
import { dirname } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { errorText, log } from './log.js';
import { PlateModel } from './model.js';
import { buildServer } from './server.js';

/** Cloud Run laisse 4 minutes à une instance pour ouvrir son port. */
const START_TIMEOUT_MS = 230_000;
const MODEL_PORT = 8118;

function stop(reason: string): never {
  log('ERROR', reason);
  process.exit(1);
}

async function main(): Promise<void> {
  const started = Date.now();
  const models = process.env.MODELS_DIR ?? '/models';
  const binary = process.env.LLAMA_SERVER ?? '/app/llama-server';
  const engine = spawn(
    binary,
    [
      '--model', `${models}/model.gguf`, '--mmproj', `${models}/mmproj.gguf`,
      // Joignable depuis le conteneur seulement
      '--host', '127.0.0.1', '--port', String(MODEL_PORT),
      // Tout sur la carte graphique s'il y en a une ; une photo à la fois, aucune mémoire des précédentes
      '--n-gpu-layers', '99', '--ctx-size', '8192', '--parallel', '1', '--cache-ram', '0',
      // Tous les processeurs alloués : sans carte graphique, ce sont eux qui lisent l'image
      '--threads', String(availableParallelism()),
    ],
    // Il cherche ses bibliothèques dans son dossier de départ
    { stdio: 'inherit', cwd: dirname(binary) },
  );
  engine.on('error', (error) => stop(`llama-server : ${error.message}`));
  engine.on('exit', (code) => stop(`llama-server arrêté (code ${code})`));
  const model = new PlateModel(`http://127.0.0.1:${MODEL_PORT}`);
  while (!(await model.ready())) {
    if (Date.now() - started > START_TIMEOUT_MS) throw new Error('llama-server ne démarre pas');
    await sleep(250);
  }

  // Le port n'ouvre qu'une fois le modèle chargé : Cloud Run garde les requêtes en attente jusque-là
  const server = buildServer(model);
  server.listen(Number(process.env.PORT ?? 8080), '0.0.0.0', () =>
    log('INFO', `plate-reader prêt en ${Math.round((Date.now() - started) / 1000)} s`),
  );
  process.once('SIGTERM', () => {
    engine.removeAllListeners('exit');
    server.close(() => engine.kill());
  });
}

await main().catch((error: unknown) => stop(errorText(error)));
