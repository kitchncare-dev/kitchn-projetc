import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import {
  ApiException,
  UNIQUE_VIOLATION,
} from '../../core/errors/api-exceptions.js';
import { Prisma } from '../../generated/prisma/client.js';
import {
  OrganizationAccessService,
  OUT_OF_SCOPE,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import type { LibraryDto } from './dto/library.dto.js';

const LIBRARY_INCLUDE = {
  establishment: { select: { name: true, archivedAt: true } },
  _count: { select: { equipment: { where: { archivedAt: null } } } },
} satisfies Prisma.LibraryInclude;

type LibraryRow = Prisma.LibraryGetPayload<{ include: typeof LIBRARY_INCLUDE }>;

const NAME_TAKEN = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'Une bibliothèque porte déjà ce nom dans cet établissement',
    'library_name_taken',
  );

function toDto(library: LibraryRow): LibraryDto {
  return {
    id: library.id,
    organization_id: library.organizationId,
    establishment_id: library.establishmentId,
    establishment_name: library.establishment.name,
    name: library.name,
    equipment_count: library._count.equipment,
    created_at: library.createdAt.toISOString(),
  };
}

function isUniqueViolation(error: unknown): boolean {
  return (
    error instanceof Prisma.PrismaClientKnownRequestError &&
    error.code === UNIQUE_VIOLATION
  );
}

/**
 * Bibliothèques d'équipements (F08) : une bibliothèque est rangée dans un établissement (site physique).
 * L'accès (organisation, établissement, permission) est vérifié avant, par OrganizationAccessGuard.
 */
@Injectable()
export class LibrariesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: OrganizationAccessService,
  ) {}

  async listForEstablishment(establishmentId: string): Promise<LibraryDto[]> {
    const libraries = await this.prisma.client.library.findMany({
      where: { establishmentId },
      include: LIBRARY_INCLUDE,
      orderBy: { name: 'asc' },
    });
    return libraries.map(toDto);
  }

  /** Bibliothèques des établissements visibles par l'utilisateur (choix d'une destination de déplacement). */
  async listForOrganization(
    access: OrganizationAccess,
    userId: string,
  ): Promise<LibraryDto[]> {
    const establishments = await this.access.accessibleEstablishmentIds(
      access,
      userId,
    );
    const libraries = await this.prisma.client.library.findMany({
      where: {
        organizationId: access.organization.id,
        establishmentId: establishments ? { in: establishments } : undefined,
      },
      include: LIBRARY_INCLUDE,
      orderBy: [{ establishment: { name: 'asc' } }, { name: 'asc' }],
    });
    return libraries.map(toDto);
  }

  async get(id: string): Promise<LibraryDto> {
    const library = await this.prisma.client.library.findUnique({
      where: { id },
      include: LIBRARY_INCLUDE,
    });
    if (!library) throw OUT_OF_SCOPE('library');
    return toDto(library);
  }

  async create(
    organizationId: string,
    establishmentId: string,
    name: string,
    userId: string,
  ): Promise<LibraryDto> {
    const establishment = await this.prisma.client.establishment.findUnique({
      where: { id: establishmentId },
      select: { archivedAt: true },
    });
    if (!establishment) throw OUT_OF_SCOPE('establishment');
    if (establishment.archivedAt) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Cet établissement est archivé',
        'establishment_archived',
      );
    }
    try {
      const created = await this.prisma.client.library.create({
        data: { organizationId, establishmentId, name, createdById: userId },
        include: LIBRARY_INCLUDE,
      });
      return toDto(created);
    } catch (error) {
      if (isUniqueViolation(error)) throw NAME_TAKEN();
      throw error;
    }
  }

  async rename(id: string, name: string): Promise<LibraryDto> {
    try {
      const updated = await this.prisma.client.library.update({
        where: { id },
        data: { name },
        include: LIBRARY_INCLUDE,
      });
      return toDto(updated);
    } catch (error) {
      if (isUniqueViolation(error)) throw NAME_TAKEN();
      throw error;
    }
  }
}
