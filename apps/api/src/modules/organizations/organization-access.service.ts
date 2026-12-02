import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Organization } from '../../generated/prisma/client.js';
import { PermissionsService } from '../permissions/permissions.service.js';

/** Droits d'un utilisateur dans une organisation, résolus pour une requête. */
export interface OrganizationAccess {
  organization: Organization;
  roleId: string;
  roleCode: string;
  permissions: Set<string>;
}

/** Ressource hors périmètre : 404, pour ne pas révéler son existence (docs/architecture/securite.md). */
export const OUT_OF_SCOPE = (
  kind: 'organization' | 'establishment' = 'organization',
) =>
  kind === 'organization'
    ? new ApiException(
        HttpStatus.NOT_FOUND,
        'Organisation introuvable',
        'organization_not_found',
      )
    : new ApiException(
        HttpStatus.NOT_FOUND,
        'Établissement introuvable',
        'establishment_not_found',
      );

/** Format d'un identifiant (UUID). */
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Permission qui donne accès à tous les établissements (sinon : seulement ceux attribués). */
export const ESTABLISHMENT_ACCESS_ALL = 'establishment.access_all';

/**
 * Contrôle de périmètre des organisations (F04) : appartenance active + permissions du rôle.
 * Toute lecture ou écriture d'une donnée d'organisation passe par ici.
 */
@Injectable()
export class OrganizationAccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
  ) {}

  /** Droits de l'utilisateur dans l'organisation, ou null s'il n'en est pas membre actif. */
  async resolve(
    userId: string,
    organizationId: string,
  ): Promise<OrganizationAccess | null> {
    const membership =
      await this.prisma.client.organizationMembership.findUnique({
        where: { organizationId_userId: { organizationId, userId } },
        include: { organization: true, role: true },
      });
    if (
      !membership ||
      membership.revokedAt ||
      membership.organization.archivedAt
    )
      return null;
    return {
      organization: membership.organization,
      roleId: membership.roleId,
      roleCode: membership.role.code,
      permissions: new Set(
        await this.permissions.getRolePermissionCodes(membership.roleId),
      ),
    };
  }

  /**
   * Exige une permission dans l'organisation : 404 si l'utilisateur n'en est pas membre (hors périmètre),
   * 403 si son rôle n'a pas la permission, 403 pour toute écriture dans une organisation suspendue.
   */
  async require(
    userId: string,
    organizationId: string,
    permission: string,
    kind: 'organization' | 'establishment' = 'organization',
  ): Promise<OrganizationAccess> {
    const access = await this.resolve(userId, organizationId);
    if (!access) throw OUT_OF_SCOPE(kind);
    if (!access.permissions.has(permission)) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'Accès interdit',
        'forbidden',
      );
    }
    if (
      access.organization.status === 'SUSPENDED' &&
      !permission.endsWith('.read')
    ) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'Cette organisation est suspendue',
        'organization_suspended',
      );
    }
    return access;
  }

  /** L'utilisateur voit-il cet établissement ? Oui avec establishment.access_all, sinon s'il lui est attribué. */
  async canAccessEstablishment(
    access: OrganizationAccess,
    userId: string,
    establishmentId: string,
  ): Promise<boolean> {
    if (access.permissions.has(ESTABLISHMENT_ACCESS_ALL)) return true;
    const link = await this.prisma.client.establishmentMembership.findUnique({
      where: { establishmentId_userId: { establishmentId, userId } },
      select: { revokedAt: true },
    });
    return link !== null && link.revokedAt === null;
  }

  /** Organisation d'un établissement (pour les routes /v1/establishments/{id}), ou null. */
  async organizationOfEstablishment(
    establishmentId: string,
  ): Promise<string | null> {
    const establishment = await this.prisma.client.establishment.findUnique({
      where: { id: establishmentId },
      select: { organizationId: true },
    });
    return establishment?.organizationId ?? null;
  }

  /** Rôles et permissions de l'utilisateur dans chacune de ses organisations actives. */
  async listForUser(
    userId: string,
  ): Promise<
    { organizationId: string; roles: string[]; permissions: string[] }[]
  > {
    const memberships =
      await this.prisma.client.organizationMembership.findMany({
        where: { userId, revokedAt: null, organization: { archivedAt: null } },
        include: { role: true },
        orderBy: { createdAt: 'asc' },
      });
    return Promise.all(
      memberships.map(async (membership) => ({
        organizationId: membership.organizationId,
        roles: [membership.role.code],
        permissions: await this.permissions.getRolePermissionCodes(
          membership.roleId,
        ),
      })),
    );
  }
}
