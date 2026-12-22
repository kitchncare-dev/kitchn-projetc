import { Logger, Module } from '@nestjs/common';
import { NestFactory } from '@nestjs/core';
import { DatabaseModule } from './core/database/database.module.js';
import { FilesModule } from './modules/files/files.module.js';
import { VideoConversionService } from './modules/files/video-conversion.service.js';

@Module({ imports: [DatabaseModule, FilesModule] })
class VideoJobModule {}

/**
 * Job de conversion des vidéos (Cloud Run Job my-api-video, APP_PROCESS=video, ADR 0026) : convertit les vidéos en
 * attente puis s'arrête. Sans argument : chaque exécution prend elle-même son travail en base, plusieurs exécutions
 * simultanées ne se gênent pas. Code de sortie 0 même si une vidéo échoue (son échec est enregistré en base) ;
 * 1 seulement si le job lui-même n'a pas pu tourner (base injoignable…), pour que Cloud Run le signale.
 */
async function run(): Promise<void> {
  const logger = new Logger('VideoJob');
  const app = await NestFactory.createApplicationContext(VideoJobModule, {
    logger: ['log', 'warn', 'error'],
  });
  try {
    await app.get(VideoConversionService).runAll();
  } catch (error) {
    logger.error(
      `Job de conversion interrompu : ${error instanceof Error ? error.message : String(error)}`,
    );
    process.exitCode = 1;
  } finally {
    await app.close();
  }
}
await run();
