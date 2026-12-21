import { Module } from '@nestjs/common';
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
    VideoFeature,
    VideoSourceStorage,
    VideoLauncher,
  ],
})
export class FilesModule {}
