import { Module, type OnApplicationShutdown } from '@nestjs/common';
import { resolveRedisOptions } from '../../core/queue/redis-config.js';
import { FileScanFeature, resolveFileScannerUrl } from './file-scan-config.js';
import {
  BullMqFileScanQueue,
  FileScanQueue,
  NoopFileScanQueue,
} from './file-scan-queue.js';
import { FileScanService } from './file-scan.service.js';
import {
  DisabledFileScanner,
  FileScanner,
  HttpFileScanner,
} from './file-scanner.js';
import { FileStorage } from './file-storage.js';
import { resolveFilesBucket } from './files-config.js';
import { FilesService } from './files.service.js';
import { GcsFileStorage } from './gcs-file-storage.js';
import { MediaController } from './media.controller.js';
import { MediaRetentionService } from './media-retention.service.js';
import { resolveVideoConfig } from './video-config.js';
import { VideoConversionService } from './video-conversion.service.js';
import { VideoFeature } from './video-feature.js';
import {
  CloudRunVideoLauncher,
  NoopVideoLauncher,
  VideoLauncher,
} from './video-launcher.js';
import {
  GcsVideoSourceStorage,
  MemoryVideoSourceStorage,
  VideoSourceStorage,
} from './video-source-storage.js';
import { MemoryFileStorage } from './memory-file-storage.js';

/** Stockage des fichiers (ADR 0008) : Cloud Storage sur Cloud Run, mémoire ailleurs. */
@Module({
  controllers: [MediaController],
  providers: [
    FilesService,
    MediaRetentionService,
    VideoConversionService,
    {
      provide: FileStorage,
      useFactory: (): FileStorage => {
        const bucket = resolveFilesBucket();
        return bucket ? new GcsFileStorage(bucket) : new MemoryFileStorage();
      },
    },
    // Antivirus (ADR 0028) : service file-scanner s'il est déployé, sinon rien n'est analysé ni retenu
    FileScanService,
    {
      provide: FileScanFeature,
      useFactory: () => new FileScanFeature(resolveFileScannerUrl()),
    },
    {
      provide: FileScanner,
      inject: [FileScanFeature],
      useFactory: (feature: FileScanFeature): FileScanner =>
        feature.url
          ? new HttpFileScanner(feature.url)
          : new DisabledFileScanner(),
    },
    {
      provide: FileScanQueue,
      inject: [FileScanFeature],
      useFactory: (feature: FileScanFeature): FileScanQueue => {
        const redis = feature.enabled ? resolveRedisOptions() : null;
        return redis ? new BullMqFileScanQueue(redis) : new NoopFileScanQueue();
      },
    },
    // Vidéos (ADR 0026) : bucket des sources et job Cloud Run, ou mémoire et lancement sans effet hors de Cloud Run
    {
      provide: VideoFeature,
      useFactory: () => new VideoFeature(resolveVideoConfig()),
    },
    {
      provide: VideoSourceStorage,
      inject: [VideoFeature],
      useFactory: (feature: VideoFeature): VideoSourceStorage =>
        feature.config?.mode === 'cloud'
          ? new GcsVideoSourceStorage(feature.config.uploadsBucket)
          : new MemoryVideoSourceStorage(),
    },
    {
      provide: VideoLauncher,
      inject: [VideoFeature],
      useFactory: (feature: VideoFeature): VideoLauncher =>
        feature.config?.mode === 'cloud'
          ? new CloudRunVideoLauncher(feature.config.job)
          : new NoopVideoLauncher(),
    },
  ],
  exports: [
    FilesService,
    MediaRetentionService,
    VideoConversionService,
    FileStorage,
    FileScanFeature,
    FileScanService,
    VideoFeature,
    VideoSourceStorage,
    VideoLauncher,
  ],
})
export class FilesModule implements OnApplicationShutdown {
  constructor(private readonly scanQueue: FileScanQueue) {}

  async onApplicationShutdown(): Promise<void> {
    await this.scanQueue.close();
  }
}
