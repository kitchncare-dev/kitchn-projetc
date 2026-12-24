import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { detectFileType } from '../files/file-type.js';
import { FilesService, type UploadedFileData } from '../files/files.service.js';
import type { PhotoLinkDto } from './dto/user.dto.js';

/**
 * Photo de profil de la personne connectée. Un technicien a la sienne sur son dossier (F10, montrée aux restaurateurs
 * servis) : elle est lue ici, jamais écrite. Les autres l'ont sur leur compte, vue d'eux seuls.
 */
@Injectable()
export class ProfilePhotoService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly files: FilesService,
  ) {}

  async hasPhoto(userId: string): Promise<boolean> {
    return (await this.fileOf(userId)) !== null;
  }

  /** Une image, rangée dans une organisation active de la personne (tout fichier appartient à une organisation). */
  async set(
    userId: string,
    upload: UploadedFileData | undefined,
  ): Promise<void> {
    const type = upload ? detectFileType(upload.buffer) : null;
    if (type && !type.startsWith('image/'))
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'La photo doit être une image : JPEG, PNG, WebP ou HEIC',
        'unsupported_file_type',
      );
    const [technician, membership] = await Promise.all([
      this.prisma.client.technicianProfile.findUnique({
        where: { userId },
        select: { id: true },
      }),
      this.prisma.client.organizationMembership.findFirst({
        where: {
          userId,
          revokedAt: null,
          organization: { status: 'ACTIVE' },
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { organizationId: true },
      }),
    ]);
    if (technician)
      throw new ApiException(
        HttpStatus.CONFLICT,
        'La photo d’un technicien se change dans son profil technicien',
        'technician_photo_expected',
      );
    if (!membership)
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Rejoignez ou créez une organisation avant d’ajouter une photo',
        'organization_required',
      );
    const prepared = await this.files.prepare(upload);
    await this.prisma.client.$transaction(async (tx) => {
      const file = await this.files.store(
        tx,
        membership.organizationId,
        userId,
        prepared,
      );
      await tx.user.update({
        where: { id: userId },
        data: { photoFileId: file.id },
      });
    });
  }

  /** Retire la photo du compte (le fichier est conservé). Sans photo : sans effet. */
  async remove(userId: string): Promise<void> {
    await this.prisma.client.user.update({
      where: { id: userId },
      data: { photoFileId: null },
    });
  }

  /** Lien temporaire ; 404 sans photo, ou si la personne a quitté l'organisation où le fichier est rangé (RLS). */
  async link(userId: string): Promise<PhotoLinkDto> {
    const file = await this.fileOf(userId);
    if (!file)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Aucune photo de profil',
        'photo_not_found',
      );
    const link = await this.files.signedUrl(file.id, {
      reader: file.organizationId,
    });
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
  }

  private async fileOf(
    userId: string,
  ): Promise<{ id: string; organizationId: string } | null> {
    const select = { photo: { select: { id: true, organizationId: true } } };
    const [technician, user] = await Promise.all([
      this.prisma.client.technicianProfile.findUnique({
        where: { userId },
        select,
      }),
      this.prisma.client.user.findUnique({ where: { id: userId }, select }),
    ]);
    return technician?.photo ?? user?.photo ?? null;
  }
}
