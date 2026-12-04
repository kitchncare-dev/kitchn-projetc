import { NestFactory } from '@nestjs/core';
import { isWorkerProcess } from './process-role.js';

async function bootstrap(): Promise<void> {
  // Modules chargés à la demande : le worker ne charge pas l'application HTTP, et inversement
  const { AppModule } = await import('./app.module.js');
  const { configureApp } = await import('./app.setup.js');
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();
  // Cloud Run fournit PORT (8080).
  await app.listen(process.env.PORT ?? 8080, '0.0.0.0');
}

// Même image pour my-api et my-api-worker : APP_PROCESS=worker lance le worker (src/worker.ts)
if (isWorkerProcess()) await import('./worker.js');
else await bootstrap();
