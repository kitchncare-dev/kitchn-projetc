import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Prisma } from '../../generated/prisma/client.js';
import { FilesService, type UploadedFileData } from '../files/files.service.js';
import { OUT_OF_SCOPE } from '../organizations/organization-access.service.js';
import type {
  DownloadLinkDto,
  EquipmentDocumentDto,
  UploadEquipmentDocumentDto,
} from './dto/document.dto.js';
import { EquipmentService } from './equipment.service.js';

const DOCUMENT_INCLUDE = {
  file: { select: { originalName: true, mimeType: true, sizeBytes: true } },
} satisfies Prisma.EquipmentDocumentInclude;

type DocumentRow = Prisma.EquipmentDocumentGetPayload<{
  include: typeof DOCUMENT_INCLUDE;
}>;

function toDto(document: DocumentRow): EquipmentDocumentDto {
  return {
    id: document.id,
    equipment_id: document.equipmentId,
    kind: document.kind,
    title: document.title,
    original_name: document.file.originalName,
    mime_type: document.file.mimeType,
    size_bytes: document.file.sizeBytes,
    archived_at: document.archivedAt?.toISOString() ?? null,
    created_at: document.createdAt.toISOString(),
  };
}

/**
 * Photos et documents d'un équipement (F08) : photo, plaque signalétique, garantie, facture, notice.
 * Le fichier passe par FilesService (contrôle du type réel, bucket privé) ; la lecture se fait par un lien
 * temporaire. Ajout et archivage notés dans l'historique de l'équipement.
 */
@Injectable()
export class EquipmentDocumentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
    private readonly equipment: EquipmentService,
  ) {}

  async list(
    equipmentId: string,
    includeArchived: boolean,
  ): Promise<EquipmentDocumentDto[]> {
    const documents = await this.prisma.client.equipmentDocument.findMany({
      where: { equipmentId, archivedAt: includeArchived ? undefined : null },
      include: DOCUMENT_INCLUDE,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
    });
    return documents.map(toDto);
  }

  async add(
    equipmentId: string,
    input: UploadEquipmentDocumentDto,
    upload: UploadedFileData | undefined,
    userId: string,
  ): Promise<EquipmentDocumentDto> {
    const equipment = await this.equipment.find(equipmentId);
    if (equipment.archivedAt) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Cet équipement est archivé : le restaurer avant d’y ajouter un document',
        'equipment_archived',
      );
    }
    const prepared = await this.files.prepare(upload);
    const document = await this.prisma.client.$transaction(async (tx) => {
      const file = await this.files.store(
        tx,
        equipment.organizationId,
        userId,
        prepared,
      );
      const created = await tx.equipmentDocument.create({
        data: {
          organizationId: equipment.organizationId,
          equipmentId,
          fileId: file.id,
          kind: input.kind,
          title: input.title ?? null,
          createdById: userId,
        },
        include: DOCUMENT_INCLUDE,
      });
      await this.equipment.addEvent(tx, equipment, 'DOCUMENT_ADDED', userId, {
        document_id: created.id,
        kind: created.kind,
        title: created.title,
      });
      return created;
    });
    return toDto(document);
  }

  /** Lien temporaire vers le fichier (droits vérifiés par la garde : document d'un équipement accessible). */
  async downloadLink(documentId: string): Promise<DownloadLinkDto> {
    const document = await this.get(documentId);
    const link = await this.files.signedUrl(document.fileId, {
      reader: document.organizationId,
    });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  /** Archivage (le fichier est conservé, comme tout l'historique de l'équipement). */
  async archive(
    documentId: string,
    userId: string,
  ): Promise<EquipmentDocumentDto> {
    const current = await this.get(documentId);
    const document = await this.prisma.client.$transaction(async (tx) => {
      const { count } = await tx.equipmentDocument.updateMany({
        where: { id: documentId, archivedAt: null },
        data: { archivedAt: new Date() },
      });
      if (count !== 1) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Ce document est déjà archivé',
          'document_already_archived',
        );
      }
      await this.equipment.addEvent(
        tx,
        { id: current.equipmentId, organizationId: current.organizationId },
        'DOCUMENT_ARCHIVED',
        userId,
        { document_id: documentId, kind: current.kind, title: current.title },
      );
      return tx.equipmentDocument.findUniqueOrThrow({
        where: { id: documentId },
        include: DOCUMENT_INCLUDE,
      });
    });
    return toDto(document);
  }

  private async get(documentId: string): Promise<DocumentRow> {
    const document = await this.prisma.client.equipmentDocument.findUnique({
      where: { id: documentId },
      include: DOCUMENT_INCLUDE,
    });
    if (!document) throw OUT_OF_SCOPE('equipment_document');
    return document;
  }
}
