import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { configureApp } from './app.setup.js';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);
  configureApp(app);
  app.enableShutdownHooks();
  // Cloud Run fournit PORT (8080).
  await app.listen(process.env.PORT ?? 8080, '0.0.0.0');
}
await bootstrap();
