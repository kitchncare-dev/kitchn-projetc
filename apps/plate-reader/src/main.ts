import { availableParallelism } from 'node:os';
import { errorText, log } from './log.js';
import { PlateOcr } from './ocr.js';
import { buildServer } from './server.js';

async function main(): Promise<void> {
  const started = Date.now();
  const ocr = await PlateOcr.load(process.env.MODELS_DIR ?? '/models', availableParallelism());
  // Le port n'ouvre qu'une fois les modèles chargés : Cloud Run garde les requêtes en attente jusque-là
  const server = buildServer(ocr, { logText: process.env.LOG_PLATE_TEXT === 'true' });
  server.listen(Number(process.env.PORT ?? 8080), '0.0.0.0', () => log('INFO', `plate-reader prêt en ${Date.now() - started} ms`));
  process.once('SIGTERM', () => server.close());
}

await main().catch((error: unknown) => {
  log('ERROR', errorText(error));
  process.exit(1);
});
