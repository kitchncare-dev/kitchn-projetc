import { Logger } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { createServer } from 'node:http';
import { resolveRedisOptions } from './core/queue/redis-config.js';
import { resolveMailConfig } from './modules/mail/mail-config.js';
import { WorkerModule } from './worker/worker.module.js';

/**
 * Processus worker (service Cloud Run my-api-worker, ADR 0010). Contexte Nest sans serveur HTTP : aucune route
 * métier n'est exposée (les modules importés déclarent des contrôleurs, mais la garde d'authentification n'existe
 * que dans l'API). Un serveur minimal répond seulement à /health, pour Cloud Run.
 */
async function bootstrap(): Promise<void> {
  // Configuration exigée sur Cloud Run (clé SendGrid comprise) : on échoue au démarrage plutôt qu'en silence.
  resolveMailConfig(process.env, true);
  resolveRedisOptions();
  const app = await NestFactory.createApplicationContext(WorkerModule);
  app.enableShutdownHooks();

  const server = createServer((req, res) => {
    const healthy = req.method === 'GET' && req.url === '/health';
    res.writeHead(healthy ? 200 : 404, { 'content-type': 'application/json' });
    res.end(
      JSON.stringify(healthy ? { status: 'OK' } : { status: 'NOT_FOUND' }),
    );
  });
  const port = Number(process.env.PORT ?? 8080);
  server.listen(port, '0.0.0.0', () =>
    new Logger('Worker').log(`Worker démarré (santé sur le port ${port}).`),
  );
  const close = () => server.close();
  process.once('SIGTERM', close);
  process.once('SIGINT', close);
}
await bootstrap();
