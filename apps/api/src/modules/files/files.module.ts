import { Module } from '@nestjs/common';
import { FileStorage } from './file-storage.js';
import { resolveFilesBucket } from './files-config.js';
import { FilesService } from './files.service.js';
import { GcsFileStorage } from './gcs-file-storage.js';
import { MediaRetentionService } from './media-retention.service.js';
import { MemoryFileStorage } from './memory-file-storage.js';

/** Stockage des fichiers (ADR 0008) : Cloud Storage sur Cloud Run, mémoire ailleurs. */
@Module({
  providers: [
    FilesService,
    MediaRetentionService,
    {
      provide: FileStorage,
      useFactory: (): FileStorage => {
        const bucket = resolveFilesBucket();
        return bucket ? new GcsFileStorage(bucket) : new MemoryFileStorage();
      },
    },
  ],
  exports: [FilesService, MediaRetentionService],
})
export class FilesModule {}
