import { createHash, randomUUID } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { File } from '../../generated/prisma/client.js';
import { EPHEMERAL_PREFIX, FileStorage, type SignedUrl } from './file-storage.js';
import {
  ACCEPTED_TYPES,
  cleanFileName,
  detectFileType,
  MAX_FILE_BYTES,
} from './file-type.js';

/** Fichier reçu dans une requête multipart (seuls les champs utiles de multer). */
export interface UploadedFileData {
  buffer: Buffer;
  originalname: string;
  size: number;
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
  ) {}

  /** Contrôle et dépose le contenu, puis enregistre la fiche dans la transaction de l'appelant. */
  async store(
    tx: Tx,
    organizationId: string,
    uploadedById: string,
    upload: UploadedFileData | undefined,
    options: { ephemeral?: boolean } = {},
  ): Promise<File> {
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
    const mimeType = detectFileType(upload.buffer);
    if (!mimeType) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Type de fichier non accepté : JPEG, PNG, WebP, HEIC ou PDF',
        'unsupported_file_type',
      );
    }
    // Média d'intervention (pièce jointe, photo de message ou du compte rendu) : préfixe effaçable (ADR 0025)
    const storageKey = `${options.ephemeral ? EPHEMERAL_PREFIX : ''}org/${organizationId}/${randomUUID()}`;
    // Dépôt d'abord : si l'enregistrement échoue ensuite, il ne reste qu'un objet orphelin (jamais une fiche sans contenu)
    await this.storage.save(storageKey, upload.buffer, mimeType);
    return tx.file.create({
      data: {
        organizationId,
        storageKey,
        originalName: cleanFileName(
          upload.originalname,
          ACCEPTED_TYPES[mimeType],
        ),
        mimeType,
        sizeBytes: upload.buffer.length,
        sha256: createHash('sha256').update(upload.buffer).digest('hex'),
        uploadedById,
      },
    });
  }

  /** Lien de lecture de quelques minutes (les droits ont été vérifiés par l'appelant). */
  async signedUrl(fileId: string): Promise<SignedUrl> {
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
    return this.storage.signedReadUrl(file.storageKey, {
      fileName: file.originalName,
      contentType: file.mimeType,
    });
  }
}
