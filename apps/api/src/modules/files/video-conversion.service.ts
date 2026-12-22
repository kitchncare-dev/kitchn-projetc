import { Injectable, Logger } from '@nestjs/common';
import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm, stat } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { PrismaService } from '../../core/database/prisma.service.js';
import { FileStorage } from './file-storage.js';
import { VideoLauncher } from './video-launcher.js';
import { VideoSourceStorage } from './video-source-storage.js';
import {
  detectVideoContainer,
  InvalidVideoError,
  posterArgs,
  probe,
  readHead,
  run,
  transcodeArgs,
} from './video-transcoder.js';

/** Bail d'une vidéo prise par une exécution : au-delà, une autre exécution peut la reprendre. */
export const VIDEO_LEASE_SECONDS = 20 * 60;
/**
 * Conversions en cours en même temps, toutes exécutions confondues (ADR 0026, amendement du 2026-12-22) : au-delà,
 * la vidéo attend qu'une exécution en cours la prenne (coût et quotas maîtrisés lors d'un pic).
 */
export const VIDEO_MAX_ACTIVE = 3;
/** Une exécution ne prend plus de vidéo après ce délai (le job est arrêté à 15 minutes). */
const RUN_BUDGET_MS = 10 * 60 * 1000;

interface Claimed {
  file_id: string;
  organization_id: string;
  source_key: string;
  storage_key: string;
  attempts: number;
}

export interface VideoRunReport {
  ready: number;
  failed: number;
  retried: number;
}

/**
 * Job de conversion des vidéos (ADR 0026, Cloud Run Job my-api-video, APP_PROCESS=video) : prend les vidéos en
 * attente une à une (`app.video_claim`, sans conflit entre exécutions, {@link VIDEO_MAX_ACTIVE} conversions en cours au
 * plus), les convertit, dépose la vidéo et son
 * aperçu dans le bucket des fichiers, puis marque la fiche prête (`app.video_ready`) ou en échec
 * (`app.video_failed` : définitif si la source est en cause, sinon reprise 2 minutes plus tard, 3 tentatives en tout).
 */
@Injectable()
export class VideoConversionService {
  private readonly logger = new Logger(VideoConversionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FileStorage,
    private readonly sources: VideoSourceStorage,
    private readonly launcher: VideoLauncher,
  ) {}

  /**
   * Convertit les vidéos en attente jusqu'à épuisement (ou fin du budget de temps). S'arrête aussitôt si
   * `maxActive` conversions sont déjà en cours ailleurs : l'une d'elles prendra la suite.
   */
  async runAll(
    tools: { ffmpeg?: string; ffprobe?: string } = {},
    maxActive = VIDEO_MAX_ACTIVE,
  ): Promise<VideoRunReport> {
    const report: VideoRunReport = { ready: 0, failed: 0, retried: 0 };
    const started = Date.now();
    while (Date.now() - started < RUN_BUDGET_MS) {
      const [claimed] = await this.prisma.client.$queryRaw<Claimed[]>`
        SELECT * FROM app.video_claim(${VIDEO_LEASE_SECONDS}::integer, ${maxActive}::integer)`;
      if (!claimed) break;
      const outcome = await this.convert(claimed, tools);
      report[outcome] += 1;
    }
    this.logger.log(
      `video_job ready=${report.ready} failed=${report.failed} retried=${report.retried}`,
    );
    return report;
  }

  /**
   * Balayage du worker (toutes les 5 minutes) : relance le job s'il reste des vidéos en souffrance, avec autant
   * d'exécutions que de places (au plus {@link VIDEO_MAX_ACTIVE}) ; une exécution de trop s'arrête aussitôt.
   */
  async sweep(): Promise<number> {
    const [row] = await this.prisma.client.$queryRaw<{ waiting: number }[]>`
      SELECT app.video_sweep() AS waiting`;
    const waiting = row?.waiting ?? 0;
    for (let run = 0; run < Math.min(waiting, VIDEO_MAX_ACTIVE); run += 1) {
      await this.launcher.launch('sweep');
    }
    return waiting;
  }

  private async convert(
    video: Claimed,
    tools: { ffmpeg?: string; ffprobe?: string },
  ): Promise<keyof VideoRunReport> {
    const ffmpeg = tools.ffmpeg ?? 'ffmpeg';
    const dir = await mkdtemp(join(tmpdir(), 'video-'));
    const source = join(dir, 'source');
    const output = join(dir, 'video.mp4');
    const poster = join(dir, 'poster.jpg');
    try {
      await this.sources.download(video.source_key, source);
      const container = detectVideoContainer(await readHead(source));
      if (!container)
        throw new InvalidVideoError('Format non reconnu (ni MP4/MOV ni WebM)');
      const probed = await probe(source, container, tools.ffprobe);
      await run(
        ffmpeg,
        transcodeArgs(source, container, probed, output),
        12 * 60_000,
      );
      const result = await probe(output, 'mov', tools.ffprobe);
      await run(ffmpeg, posterArgs(output, result.durationS, poster), 60_000);

      const posterKey = `${video.storage_key}.poster.jpg`;
      await this.files.saveFromPath(video.storage_key, output, 'video/mp4');
      await this.files.saveFromPath(posterKey, poster, 'image/jpeg');
      const { size } = await stat(output);
      const [row] = await this.prisma.client.$queryRaw<{ ok: boolean }[]>`
        SELECT app.video_ready(
          ${video.file_id}::uuid, ${size}::integer, ${await sha256(output)},
          ${Math.max(1, Math.round(result.durationS * 1000))}::integer,
          ${result.width}::integer, ${result.height}::integer, ${posterKey}
        ) AS ok`;
      this.logger.log(
        `video_ready file=${video.file_id} ok=${String(row?.ok)} bytes=${size} ${result.width}x${result.height}`,
      );
      return 'ready';
    } catch (error) {
      const permanent = error instanceof InvalidVideoError;
      const reason = error instanceof Error ? error.message : 'erreur';
      const [row] = await this.prisma.client.$queryRaw<
        { status: string | null }[]
      >`SELECT app.video_failed(${video.file_id}::uuid, ${reason}, ${permanent}) AS status`;
      this.logger.warn(
        `video_failed file=${video.file_id} attempt=${video.attempts} permanent=${permanent} status=${row?.status ?? '?'} : ${reason}`,
      );
      return row?.status === 'RETRY' ? 'retried' : 'failed';
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }
}

function sha256(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('end', () => resolve(hash.digest('hex')))
      .on('error', reject);
  });
}
