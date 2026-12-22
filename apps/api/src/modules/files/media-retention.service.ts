import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { EPHEMERAL_PREFIX, FileStorage } from './file-storage.js';

/** Fichiers traités par lot, et lots au plus par exécution (la suite est reprise le lendemain). */
export const MEDIA_RETENTION_BATCH = 200;
export const MEDIA_RETENTION_MAX_BATCHES = 20;

export interface MediaRetentionReport {
  /** Objets effacés du stockage puis fiches marquées */
  purged: number;
  /** Médias déposés avant le préfixe `ephemeral/` : marqués expirés, objet laissé au bucket (effacement manuel) */
  legacyKept: number;
  /** Effacement refusé ou en échec : fiche non marquée, reprise à la prochaine exécution */
  failed: number;
}

interface DueFile {
  file_id: string;
  storage_key: string;
  /** Image d'aperçu d'une vidéo (ADR 0026), effacée avec elle */
  poster_storage_key: string | null;
}

/**
 * Rétention des médias d'intervention (ADR 0025) : pièces jointes, photos des messages et du compte rendu sont
 * effacées du stockage 7 jours après la clôture ou l'annulation de leur demande. La sélection et le marquage
 * passent par deux fonctions SQL (`app.media_retention_due`, `app.mark_media_purged`) qui portent la règle et
 * revérifient l'échéance au marquage. L'objet est effacé avant que la fiche soit marquée : un échec laisse le
 * média visible, jamais une fiche « expirée » dont le contenu existerait encore sans être repris.
 */
@Injectable()
export class MediaRetentionService {
  private readonly logger = new Logger(MediaRetentionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
  ) {}

  async run(): Promise<MediaRetentionReport> {
    const report: MediaRetentionReport = {
      purged: 0,
      legacyKept: 0,
      failed: 0,
    };
    const failedIds = new Set<string>();
    for (let batch = 0; batch < MEDIA_RETENTION_MAX_BATCHES; batch += 1) {
      const due = await this.prisma.client.$queryRaw<DueFile[]>`
        SELECT file_id, storage_key, poster_storage_key FROM app.media_retention_due(${MEDIA_RETENTION_BATCH + failedIds.size}::integer)`;
      // Les fichiers en échec dans cette exécution reviennent en tête : on les saute
      const todo = due.filter((row) => !failedIds.has(row.file_id));
      if (todo.length === 0) break;
      const done: string[] = [];
      for (const row of todo) {
        if (!row.storage_key.startsWith(EPHEMERAL_PREFIX)) {
          // Déposé avant ADR 0025 : l'API n'a pas le droit de l'effacer, il n'est plus servi
          done.push(row.file_id);
          report.legacyKept += 1;
          continue;
        }
        try {
          await this.storage.delete(row.storage_key);
          if (row.poster_storage_key)
            await this.storage.delete(row.poster_storage_key);
          done.push(row.file_id);
          report.purged += 1;
        } catch (error) {
          failedIds.add(row.file_id);
          report.failed += 1;
          this.logger.error(
            `media_retention_delete_failed file=${row.file_id} : ${(error as Error).message}`,
          );
        }
      }
      if (done.length > 0) {
        await this.prisma.client.$queryRaw`
          SELECT app.mark_media_purged(${done}::uuid[])`;
      }
      if (todo.length < MEDIA_RETENTION_BATCH) break;
    }
    if (report.purged + report.legacyKept + report.failed > 0) {
      this.logger.log(
        `media_retention purged=${report.purged} legacy_kept=${report.legacyKept} failed=${report.failed}`,
      );
    }
    return report;
  }
}
