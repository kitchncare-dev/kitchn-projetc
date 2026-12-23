import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { type Page, type Paginated } from '../../core/pagination/pagination.js';
import type { Establishment, Prisma } from '../../generated/prisma/client.js';
import type { SignedUrl } from '../files/file-storage.js';
import { detectFileType } from '../files/file-type.js';
import { FilesService, type UploadedFileData } from '../files/files.service.js';
import { checkAddress } from '../geocoding/address-check.js';
import { type GeoPoint, Geocoder } from '../geocoding/geocoder.js';
import type {
  CreateEstablishmentDto,
  UpdateEstablishmentDto,
} from './dto/establishment.dto.js';
import {
  ESTABLISHMENT_ACCESS_ALL,
  type OrganizationAccess,
} from './organization-access.service.js';

function toData(
  input: UpdateEstablishmentDto,
): Prisma.EstablishmentUpdateInput {
  return {
    name: input.name?.trim(),
    addressLine1: input.address_line1,
    addressLine2: input.address_line2,
    postalCode: input.postal_code,
    city: input.city,
    countryCode: input.country_code,
    contactName: input.contact_name,
    contactPhone: input.contact_phone,
    accessInstructions: input.access_instructions,
    kind: input.kind,
  };
}

/**
 * Établissements (F04) : lieux d'intervention d'une organisation cliente. Seul module qui écrit dans
 * establishments et establishment_memberships. Un membre sans « establishment.access_all » ne voit que les
 * établissements qui lui sont attribués.
 */
@Injectable()
export class EstablishmentsService {
  private readonly logger = new Logger(EstablishmentsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly geocoder: Geocoder,
    private readonly files: FilesService,
  ) {}

  async create(
    access: OrganizationAccess,
    userId: string,
    input: CreateEstablishmentDto,
  ): Promise<Establishment> {
    if (access.organization.type !== 'CUSTOMER') {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Seule une organisation cliente a des établissements',
        'organization_not_customer',
      );
    }
    const countryCode = input.country_code ?? 'FR';
    const point = await checkAddress(
      this.geocoder,
      {
        addressLine1: input.address_line1,
        addressLine2: input.address_line2 ?? null,
        postalCode: input.postal_code,
        city: input.city,
        countryCode,
      },
      this.logger,
    );
    const created = await this.prisma.client.$transaction(async (tx) => {
      const establishment = await tx.establishment.create({
        data: {
          organizationId: access.organization.id,
          name: input.name.trim(),
          addressLine1: input.address_line1,
          addressLine2: input.address_line2 ?? null,
          postalCode: input.postal_code,
          city: input.city,
          countryCode,
          contactName: input.contact_name ?? null,
          contactPhone: input.contact_phone ?? null,
          accessInstructions: input.access_instructions ?? null,
          kind: input.kind ?? null,
        },
      });
      // Le créateur sans accès à tous les établissements garde l'accès à celui qu'il crée
      if (!access.permissions.has(ESTABLISHMENT_ACCESS_ALL)) {
        await tx.establishmentMembership.create({
          data: {
            establishmentId: establishment.id,
            userId,
            grantedById: userId,
          },
        });
      }
      return establishment;
    });
    await this.storeLocation(created.id, point);
    return created;
  }

  async list(
    access: OrganizationAccess,
    userId: string,
    page: Page,
    includeArchived: boolean,
  ): Promise<Paginated<Establishment>> {
    const where: Prisma.EstablishmentWhereInput = {
      organizationId: access.organization.id,
      ...(includeArchived ? {} : { archivedAt: null }),
      ...(access.permissions.has(ESTABLISHMENT_ACCESS_ALL)
        ? {}
        : { members: { some: { userId, revokedAt: null } } }),
    };
    const [items, total] = await Promise.all([
      this.prisma.client.establishment.findMany({
        where,
        orderBy: { name: 'asc' },
        ...page,
      }),
      this.prisma.client.establishment.count({ where }),
    ]);
    return { items, total };
  }

  /** Tous les établissements d'une organisation, archivés compris (back-office ; RLS : admin:organization.read). */
  async listForOrganization(
    organizationId: string,
    page: Page,
  ): Promise<Paginated<Establishment>> {
    const where = { organizationId };
    const [items, total] = await Promise.all([
      this.prisma.client.establishment.findMany({
        where,
        orderBy: { name: 'asc' },
        ...page,
      }),
      this.prisma.client.establishment.count({ where }),
    ]);
    return { items, total };
  }

  /** L'accès a déjà été vérifié par OrganizationAccessGuard (source « establishment »). */
  get(id: string): Promise<Establishment> {
    return this.prisma.client.establishment.findUniqueOrThrow({
      where: { id },
    });
  }

  async update(
    id: string,
    input: UpdateEstablishmentDto,
  ): Promise<Establishment> {
    const establishment = await this.get(id);
    if (establishment.archivedAt) throw this.archived();
    const data = toData(input);
    const address = {
      addressLine1: input.address_line1 ?? establishment.addressLine1,
      addressLine2:
        input.address_line2 === undefined
          ? establishment.addressLine2
          : input.address_line2,
      postalCode: input.postal_code ?? establishment.postalCode,
      city: input.city ?? establishment.city,
      countryCode: input.country_code ?? establishment.countryCode,
    };
    const addressChanged = (
      Object.keys(address) as (keyof typeof address)[]
    ).some((field) => address[field] !== establishment[field]);
    // Adresse vérifiée avant toute écriture : introuvable, rien n'est modifié
    const point = addressChanged
      ? await checkAddress(this.geocoder, address, this.logger)
      : undefined;
    const updated = await this.prisma.client.establishment.update({
      where: { id },
      data,
    });
    if (point !== undefined) await this.storeLocation(id, point);
    return updated;
  }

  /**
   * Photo d'accès (facultative) : remplace la précédente, qui reste stockée (les demandes déjà envoyées la
   * montrent encore au technicien). Une image seulement (pas de PDF).
   */
  async setAccessPhoto(
    id: string,
    userId: string,
    upload: UploadedFileData | undefined,
  ): Promise<Establishment> {
    const establishment = await this.get(id);
    if (establishment.archivedAt) throw this.archived();
    if (upload && upload.buffer.length > 0) {
      const type = detectFileType(upload.buffer);
      if (type && !type.startsWith('image/')) {
        throw new ApiException(
          HttpStatus.UNPROCESSABLE_ENTITY,
          'La photo doit être une image : JPEG, PNG, WebP ou HEIC',
          'unsupported_file_type',
        );
      }
    }
    const prepared = await this.files.prepare(upload);
    return this.prisma.client.$transaction(async (tx) => {
      const file = await this.files.store(
        tx,
        establishment.organizationId,
        userId,
        prepared,
      );
      // Mise à jour scalaire : passer par la relation composite toucherait aussi organization_id
      await tx.establishment.updateMany({
        where: { id },
        data: { accessPhotoFileId: file.id },
      });
      return tx.establishment.findUniqueOrThrow({ where: { id } });
    });
  }

  /** Retire la photo d'accès de la fiche (le fichier est conservé pour les demandes déjà envoyées). */
  async removeAccessPhoto(id: string): Promise<Establishment> {
    const establishment = await this.get(id);
    if (establishment.archivedAt) throw this.archived();
    // Mise à jour scalaire : déconnecter la relation composite viderait aussi organization_id
    await this.prisma.client.establishment.updateMany({
      where: { id },
      data: { accessPhotoFileId: null },
    });
    return this.get(id);
  }

  /** Lien temporaire de lecture de la photo d'accès. */
  async accessPhotoLink(id: string): Promise<SignedUrl> {
    const establishment = await this.get(id);
    if (!establishment.accessPhotoFileId) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Aucune photo d’accès pour cet établissement',
        'access_photo_not_found',
      );
    }
    return this.files.signedUrl(establishment.accessPhotoFileId, {
      reader: establishment.organizationId,
    });
  }

  /** Position de l'adresse (F11, recherche des techniciens F14) ; null : à localiser plus tard. */
  private async storeLocation(
    id: string,
    point: GeoPoint | null,
  ): Promise<void> {
    if (point) {
      await this.prisma.client.$executeRaw`
        UPDATE app.establishments
        SET location = app.ST_SetSRID(app.ST_MakePoint(${point.longitude}::float8, ${point.latitude}::float8), 4326)::app.geography,
            geocoded_at = now()
        WHERE id = ${id}::uuid`;
    } else {
      await this.prisma.client.$executeRaw`
        UPDATE app.establishments SET location = NULL, geocoded_at = NULL
        WHERE id = ${id}::uuid AND location IS NOT NULL`;
    }
  }

  async archive(id: string): Promise<Establishment> {
    const { count } = await this.prisma.client.establishment.updateMany({
      where: { id, archivedAt: null },
      data: { archivedAt: new Date() },
    });
    if (count === 0) throw this.archived();
    return this.get(id);
  }

  /** Membres à qui l'établissement est attribué (attribution active ; retirer un membre retire ses attributions). */
  async listMembers(id: string): Promise<string[]> {
    const rows = await this.prisma.client.establishmentMembership.findMany({
      where: { establishmentId: id, revokedAt: null },
      select: { userId: true },
      orderBy: { userId: 'asc' },
    });
    return rows.map((row) => row.userId);
  }

  /** Définit les membres ayant accès à l'établissement (ils doivent être membres actifs de l'organisation). */
  async setMembers(
    access: OrganizationAccess,
    id: string,
    userIds: string[],
    grantedById: string,
  ): Promise<string[]> {
    const wanted = [...new Set(userIds)];
    const members = await this.prisma.client.organizationMembership.count({
      where: {
        organizationId: access.organization.id,
        userId: { in: wanted },
        revokedAt: null,
      },
    });
    if (members !== wanted.length) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Chaque personne doit être membre de l’organisation',
        'not_a_member',
      );
    }
    const now = new Date();
    await this.prisma.client.$transaction(async (tx) => {
      const previous = (
        await tx.establishmentMembership.findMany({
          where: { establishmentId: id, revokedAt: null },
          select: { userId: true },
        })
      )
        .map((row) => row.userId)
        .sort();
      await tx.establishmentMembership.updateMany({
        where: {
          establishmentId: id,
          revokedAt: null,
          userId: { notIn: wanted },
        },
        data: { revokedAt: now },
      });
      for (const userId of wanted) {
        await tx.establishmentMembership.upsert({
          where: { establishmentId_userId: { establishmentId: id, userId } },
          create: { establishmentId: id, userId, grantedById },
          update: { revokedAt: null, grantedById },
        });
      }
      const next = [...wanted].sort();
      if (previous.join() !== next.join()) {
        await this.audit.record(
          {
            action: AuditAction.EstablishmentMembersUpdated,
            resourceType: AuditResource.Establishment,
            resourceId: id,
            actorUserId: grantedById,
            organizationId: access.organization.id,
            before: { user_ids: previous },
            after: { user_ids: next },
          },
          tx,
        );
      }
    });
    return wanted.sort();
  }

  private archived() {
    return new ApiException(
      HttpStatus.CONFLICT,
      'Cet établissement est archivé',
      'establishment_archived',
    );
  }
}
