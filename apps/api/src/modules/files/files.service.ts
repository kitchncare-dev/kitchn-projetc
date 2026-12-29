import { createHash, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { File } from '../../generated/prisma/client.js';
import {
  EPHEMERAL_PREFIX,
  FileStorage,
  VIDEO_SIGNED_URL_TTL_MS,
  type SignedUrl,
} from './file-storage.js';
import {
  ACCEPTED_TYPES,
  cleanFileName,
  detectFileType,
  MAX_FILE_BYTES,
  type AcceptedMimeType,
  uploadedFileName,
} from './file-type.js';
import { FileScanFeature, SCANNED_TYPES } from './file-scan-config.js';
import { FileScanQueue } from './file-scan-queue.js';
import { isDecodablePhoto, sanitizePhoto } from './photo-sanitizer.js';
import {
  VIDEO_MAX_DURATION_S,
  VIDEO_MAX_SOURCE_BYTES,
  VIDEO_SOURCE_TYPES,
} from './video-config.js';
import { VideoFeature } from './video-feature.js';
import { VideoLauncher } from './video-launcher.js';
import { VideoSourceStorage } from './video-source-storage.js';

/** Vidéo à préparer (ADR 0026) : ce que le navigateur annonce avant d'envoyer le fichier. */
export interface VideoUploadInput {
  fileName: string;
  contentType: string;
  sizeBytes: number;
}

/** Champs d'état d'un média pour les DTO (vidéos : ADR 0026). */
export interface MediaStateFields {
  status: 'READY' | 'UPLOADING' | 'PENDING' | 'PROCESSING' | 'FAILED';
  duration_ms: number | null;
  has_poster: boolean;
}

export function mediaState(file: {
  mediaStatus: MediaStateFields['status'];
  durationMs: number | null;
  posterStorageKey: string | null;
}): MediaStateFields {
  return {
    status: file.mediaStatus,
    duration_ms: file.durationMs,
    has_poster: file.posterStorageKey !== null,
  };
}

/** Champs de `files` à lire pour `mediaState` et `expired`. */
export const MEDIA_STATE_SELECT = {
  mediaStatus: true,
  durationMs: true,
  posterStorageKey: true,
  purgedAt: true,
} as const;

/** Clé de la source dans le bucket des sources : une par fiche, jamais réutilisée. */
export function videoSourceKey(file: {
  id: string;
  organizationId: string;
}): string {
  return `org/${file.organizationId}/${file.id}`;
}

/** Fichier reçu dans une requête multipart (seuls les champs utiles de multer). */
export interface UploadedFileData {
  buffer: Buffer;
  originalname: string;
  size: number;
}

/** Contenu contrôlé par `FilesService.prepare`, seul moyen d'en obtenir un : `store` n'accepte rien d'autre. */
export class PreparedFile {
  /** Rend le type nominal : un objet de même forme n'est pas accepté. */
  private readonly prepared = true;

  constructor(
    readonly data: Buffer,
    readonly mimeType: AcceptedMimeType,
    readonly name: string,
    readonly scanStatus: 'NOT_SCANNED' | 'CLEAN',
  ) {}
}

/**
 * Fichiers (ADR 0008) : contrôle (taille, type réel), dépôt dans le bucket privé sous un nom aléatoire,
 * fiche en base (table files, RLS). Seul module qui écrit dans files. Le contenu n'est jamais en base.
 */
@Injectable()
export class FilesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: FileStorage,
    private readonly video: VideoFeature,
    private readonly sources: VideoSourceStorage,
    private readonly launcher: VideoLauncher,
    private readonly scan: FileScanFeature,
    private readonly scanQueue: FileScanQueue,
  ) {}

  /** Vidéos disponibles (bucket des sources et job connus, ou hors de Cloud Run) : ADR 0026. */
  get videoEnabled(): boolean {
    return this.video.config !== null;
  }

  /** Refuse une opération vidéo quand la fonction n'est pas encore en service (Terraform pas appliqué). */
  assertVideoEnabled(): void {
    if (!this.videoEnabled)
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        "L'envoi de vidéos n'est pas encore disponible",
        'video_unavailable',
      );
  }

  /**
   * Prépare l'envoi direct d'une vidéo (ADR 0026) : fiche `UPLOADING` (clé finale effaçable, type du résultat
   * converti), puis session de dépôt dans le bucket des sources. Les droits ont été vérifiés par l'appelant.
   */
  async prepareVideo(
    tx: Tx,
    organizationId: string,
    uploadedById: string,
    input: VideoUploadInput,
  ): Promise<{ file: File; uploadUrl: string }> {
    this.assertVideoEnabled();
    if (!VIDEO_SOURCE_TYPES.has(input.contentType))
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Type de vidéo non accepté : MP4, MOV ou WebM',
        'unsupported_file_type',
      );
    if (input.sizeBytes > VIDEO_MAX_SOURCE_BYTES)
      throw new ApiException(
        HttpStatus.PAYLOAD_TOO_LARGE,
        `Vidéo trop volumineuse (${VIDEO_MAX_SOURCE_BYTES / 1024 / 1024} Mo au plus, ${VIDEO_MAX_DURATION_S} secondes)`,
        'file_too_large',
      );
    const name = cleanFileName(input.fileName, 'mp4').replace(
      /\.[^.]{1,5}$/,
      '',
    );
    const file = await tx.file.create({
      data: {
        organizationId,
        storageKey: `${EPHEMERAL_PREFIX}org/${organizationId}/${randomUUID()}`,
        originalName: `${name || 'video'}.mp4`,
        mimeType: 'video/mp4',
        sizeBytes: input.sizeBytes,
        sha256: null,
        uploadedById,
        mediaStatus: 'UPLOADING',
      },
    });
    const uploadUrl = await this.sources.createUploadSession(
      videoSourceKey(file),
      {
        contentType: input.contentType,
        origin: this.video.config?.origin ?? null,
      },
    );
    return { file, uploadUrl };
  }

  /**
   * Fin d'envoi (ADR 0026) : la source doit être dans le bucket, à la taille permise ; la fiche passe en attente
   * du job (fonction `app.video_upload_received`, réservée à l'auteur de l'envoi). Renvoie la fiche.
   */
  async receiveVideo(tx: Tx, fileId: string, userId: string): Promise<File> {
    this.assertVideoEnabled();
    const file = await tx.file.findUnique({ where: { id: fileId } });
    if (!file || file.mimeType !== 'video/mp4' || file.uploadedById !== userId)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Vidéo introuvable',
        'video_not_found',
      );
    if (file.mediaStatus !== 'UPLOADING')
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Cette vidéo a déjà été envoyée',
        'video_already_received',
      );
    const size = await this.sources.size(videoSourceKey(file));
    if (size === null || size === 0)
      throw new ApiException(
        HttpStatus.CONFLICT,
        "L'envoi de la vidéo n'est pas terminé",
        'video_not_uploaded',
      );
    if (size > VIDEO_MAX_SOURCE_BYTES)
      throw new ApiException(
        HttpStatus.PAYLOAD_TOO_LARGE,
        `Vidéo trop volumineuse (${VIDEO_MAX_SOURCE_BYTES / 1024 / 1024} Mo au plus)`,
        'file_too_large',
      );
    const [row] = await tx.$queryRaw<{ received: boolean }[]>`
      SELECT app.video_upload_received(${file.id}::uuid, ${size}::integer, ${videoSourceKey(file)}) AS received`;
    if (!row?.received)
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Cette vidéo a déjà été envoyée',
        'video_already_received',
      );
    return { ...file, mediaStatus: 'PENDING', sizeBytes: size };
  }

  /** Demande la conversion des vidéos reçues (après la transaction) ; un échec est rattrapé par le balayage. */
  launchVideoConversion(reason: string): Promise<boolean> {
    return this.launcher.launch(reason);
  }

  /**
   * Contrôle le contenu reçu et réécrit les photos (ADR 0028). À appeler **avant** la transaction : le décodage
   * d'une photo prend du temps processeur et attend son tour.
   */
  async prepare(upload: UploadedFileData | undefined): Promise<PreparedFile> {
    if (!upload || upload.size === 0 || upload.buffer.length === 0) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Fichier manquant ou vide (champ « file »)',
        'file_required',
      );
    }
    if (upload.buffer.length > MAX_FILE_BYTES) {
      throw new ApiException(
        HttpStatus.PAYLOAD_TOO_LARGE,
        'Fichier trop volumineux (10 Mo au plus)',
        'file_too_large',
      );
    }
    const type = detectFileType(upload.buffer);
    if (!type) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Type de fichier non accepté : JPEG, PNG, WebP, HEIC ou PDF',
        'unsupported_file_type',
      );
    }
    const name = cleanFileName(
      uploadedFileName(upload.originalname),
      ACCEPTED_TYPES[type],
    );
    if (!isDecodablePhoto(type))
      return new PreparedFile(upload.buffer, type, name, 'NOT_SCANNED');
    const photo = await sanitizePhoto(upload.buffer, type);
    return new PreparedFile(
      photo.data,
      photo.mimeType,
      photo.mimeType === type
        ? name
        : `${name.replace(/\.[^.]{1,5}$/, '')}.${ACCEPTED_TYPES[photo.mimeType]}`,
      'CLEAN',
    );
  }

  /** Dépose un contenu préparé ({@link prepare}), puis enregistre la fiche dans la transaction de l'appelant. */
  async store(
    tx: Tx,
    organizationId: string,
    uploadedById: string,
    file: PreparedFile,
    options: { ephemeral?: boolean } = {},
  ): Promise<File> {
    // Média d'intervention (pièce jointe, photo de message ou du compte rendu) : préfixe effaçable (ADR 0025)
    const storageKey = `${options.ephemeral ? EPHEMERAL_PREFIX : ''}org/${organizationId}/${randomUUID()}`;
    // Dépôt d'abord : si l'enregistrement échoue ensuite, il ne reste qu'un objet orphelin (jamais une fiche sans contenu)
    await this.storage.save(storageKey, file.data, file.mimeType);
    if (file.scanStatus === 'NOT_SCANNED') this.scanQueue.request();
    return tx.file.create({
      data: {
        organizationId,
        storageKey,
        originalName: file.name,
        mimeType: file.mimeType,
        sizeBytes: file.data.length,
        sha256: createHash('sha256').update(file.data).digest('hex'),
        uploadedById,
        scanStatus: file.scanStatus,
      },
    });
  }

  /**
   * Lien de lecture de quelques minutes (une heure pour une vidéo, ADR 0026), ou de l'image d'aperçu d'une vidéo
   * (`variant: 'poster'`). Les droits ont été vérifiés par l'appelant.
   *
   * `reader` : organisation du lecteur, ou null si elle peut être différente de celle du déposant (autre partie,
   * administration). Un fichier pas encore analysé n'est lisible que par l'organisation qui l'a déposé (ADR 0028).
   */
  async signedUrl(
    fileId: string,
    options: { reader: string | null; variant?: 'poster' },
  ): Promise<SignedUrl> {
    const file = await this.prisma.client.file.findUnique({
      where: { id: fileId },
    });
    if (!file) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Fichier introuvable',
        'file_not_found',
      );
    }
    if (file.purgedAt) {
      throw new ApiException(
        HttpStatus.GONE,
        'Média expiré : il a été effacé 7 jours après la clôture de la demande',
        'media_expired',
      );
    }
    if (file.scanStatus === 'INFECTED')
      throw new ApiException(
        HttpStatus.GONE,
        "Fichier bloqué par l'antivirus : il ne peut pas être ouvert",
        'file_infected',
      );
    if (
      this.scan.enabled &&
      file.scanStatus === 'NOT_SCANNED' &&
      SCANNED_TYPES.has(file.mimeType) &&
      options.reader !== file.organizationId
    )
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Analyse antivirus en cours : le fichier sera visible dans quelques minutes',
        'file_scan_pending',
      );
    if (file.mediaStatus === 'FAILED')
      throw new ApiException(
        HttpStatus.CONFLICT,
        "La vidéo n'a pas pu être préparée",
        'media_failed',
      );
    if (file.mediaStatus !== 'READY')
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Vidéo en préparation : elle sera visible dans quelques minutes',
        'media_processing',
      );
    if (options.variant === 'poster') {
      if (!file.posterStorageKey)
        throw new ApiException(
          HttpStatus.NOT_FOUND,
          "Pas d'image d'aperçu pour ce fichier",
          'file_not_found',
        );
      return this.storage.signedReadUrl(file.posterStorageKey, {
        fileName: file.originalName.replace(/\.mp4$/, '.jpg'),
        contentType: 'image/jpeg',
      });
    }
    return this.storage.signedReadUrl(file.storageKey, {
      fileName: file.originalName,
      contentType: file.mimeType,
      ttlMs:
        file.mimeType === 'video/mp4' ? VIDEO_SIGNED_URL_TTL_MS : undefined,
    });
  }
}
