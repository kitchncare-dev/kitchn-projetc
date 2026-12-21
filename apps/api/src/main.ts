import { NestFactory } from '@nestjs/core';
import { processRole } from './process-role.js';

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

// Même image pour my-api, my-api-worker (APP_PROCESS=worker, src/worker.ts) et le job my-api-video
// (APP_PROCESS=video, src/video-job.ts)
const role = processRole();
if (role === 'worker') await import('./worker.js');
else if (role === 'video') await import('./video-job.js');
else await bootstrap();
