import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { ScopeSource } from '../../core/auth/permissions.decorator.js';
import type { Organization } from '../../generated/prisma/client.js';
import { PermissionsService } from '../permissions/permissions.service.js';

/** Droits d'un utilisateur dans une organisation, résolus pour une requête. */
export interface OrganizationAccess {
  organization: Organization;
  roleId: string;
  roleCode: string;
  /** Permissions effectives : celles du rôle et celles déléguées au membre */
  permissions: Set<string>;
  /** Permissions du rôle seul (on ne délègue que ce que son rôle donne) */
  rolePermissions: Set<string>;
}

/**
 * Permissions qu'un membre peut recevoir en plus de son rôle (R11, 2026-12-02) : par défaut seuls les propriétaires
 * gèrent les équipements ; ils peuvent l'autoriser à d'autres membres.
 */
export const DELEGABLE_PERMISSIONS = ['equipment.manage'] as const;

/** Permissions déléguées actives d'une appartenance (à inclure dans une requête Prisma). */
export const ACTIVE_DELEGATIONS = {
  delegatedPermissions: {
    where: { revokedAt: null },
    select: { permission: { select: { code: true } } },
  },
} as const;

/** Union des permissions du rôle et des permissions déléguées, triée. */
export function effectivePermissions(
  rolePermissions: Iterable<string>,
  delegations: { permission: { code: string } }[],
): string[] {
  return [
    ...new Set([
      ...rolePermissions,
      ...delegations.map((link) => link.permission.code),
    ]),
  ].sort();
}

/** Messages « introuvable » de chaque ressource rattachée à une organisation. */
const NOT_FOUND: Record<ScopeSource, [string, string]> = {
  organization: ['Organisation introuvable', 'organization_not_found'],
  establishment: ['Établissement introuvable', 'establishment_not_found'],
  library: ['Bibliothèque introuvable', 'library_not_found'],
  equipment: ['Équipement introuvable', 'equipment_not_found'],
  equipment_document: ['Document introuvable', 'equipment_document_not_found'],
  service_request: ['Demande introuvable', 'service_request_not_found'],
  technician_offer: ['Proposition introuvable', 'offer_not_found'],
  assignment: ['Affectation introuvable', 'assignment_not_found'],
  quote: ['Devis introuvable', 'quote_not_found'],
};

/** Ressource hors périmètre : 404, pour ne pas révéler son existence (docs/architecture/securite.md). */
export const OUT_OF_SCOPE = (kind: ScopeSource = 'organization') =>
  new ApiException(
    HttpStatus.NOT_FOUND,
    NOT_FOUND[kind][0],
    NOT_FOUND[kind][1],
  );

/** Organisation (et établissement, s'il y en a un) d'une ressource désignée par une route. */
export interface ResolvedScope {
  organizationId: string;
  establishmentId: string | null;
  /**
   * Technicien à qui la ressource est adressée (proposition, mission) : dans une équipe (société, CHR), seul lui y
   * accède, ou un membre qui gère l'équipe (TEAM_MANAGE). Absent : toute l'organisation selon ses permissions.
   */
  technicianUserId?: string;
}

/** Gérer l'équipe technicienne (R14) : voir et attribuer les propositions et missions de ses techniciens. */
export const TEAM_MANAGE = 'technician.manage';

/** Publier et gérer les pièces détachées de son service technique de CHR (F31). */
export const SPARE_PART_MANAGE = 'spare_part.manage';

/** Trouve l'organisation d'une ressource (null : inexistante ou hors périmètre, la RLS la masquant). */
export type ScopeResolver = (id: string) => Promise<ResolvedScope | null>;

/** Format d'un identifiant (UUID). */
export const UUID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Permission qui donne accès à tous les établissements (sinon : seulement ceux attribués). */
export const ESTABLISHMENT_ACCESS_ALL = 'establishment.access_all';

/**
 * Contrôle de périmètre des organisations (F04) : appartenance active + permissions du rôle et permissions
 * déléguées au membre (F08).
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
        include: { organization: true, role: true, ...ACTIVE_DELEGATIONS },
      });
    if (
      !membership ||
      membership.revokedAt ||
      membership.organization.archivedAt
    )
      return null;
    const rolePermissions = await this.permissions.getRolePermissionCodes(
      membership.roleId,
    );
    return {
      organization: membership.organization,
      roleId: membership.roleId,
      roleCode: membership.role.code,
      permissions: new Set(
        effectivePermissions(rolePermissions, membership.delegatedPermissions),
      ),
      rolePermissions: new Set(rolePermissions),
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
    kind: ScopeSource = 'organization',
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

  /**
   * Résolveurs des ressources rattachées (bibliothèque, équipement…), enregistrés par les modules qui les possèdent
   * (le module organizations ne dépend pas d'eux : pas de dépendance circulaire).
   */
  private readonly resolvers = new Map<ScopeSource, ScopeResolver>();

  registerScopeResolver(source: ScopeSource, resolver: ScopeResolver): void {
    this.resolvers.set(source, resolver);
  }

  /** Organisation et établissement de la ressource désignée par une route, ou null (inexistante / hors périmètre). */
  async resolveScope(
    source: ScopeSource,
    id: string,
  ): Promise<ResolvedScope | null> {
    if (source === 'organization')
      return { organizationId: id, establishmentId: null };
    if (source === 'establishment') {
      const organizationId = await this.organizationOfEstablishment(id);
      return organizationId ? { organizationId, establishmentId: id } : null;
    }
    const resolver = this.resolvers.get(source);
    if (!resolver)
      throw new Error(`Aucun résolveur de périmètre pour « ${source} ».`);
    return resolver(id);
  }

  /**
   * Établissements visibles par l'utilisateur dans l'organisation : null = tous (establishment.access_all),
   * sinon ceux qui lui sont attribués.
   */
  async accessibleEstablishmentIds(
    access: OrganizationAccess,
    userId: string,
  ): Promise<string[] | null> {
    if (access.permissions.has(ESTABLISHMENT_ACCESS_ALL)) return null;
    const links = await this.prisma.client.establishmentMembership.findMany({
      where: {
        userId,
        revokedAt: null,
        establishment: { organizationId: access.organization.id },
      },
      select: { establishmentId: true },
    });
    return links.map((link) => link.establishmentId);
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
        include: { role: true, ...ACTIVE_DELEGATIONS },
        orderBy: { createdAt: 'asc' },
      });
    return Promise.all(
      memberships.map(async (membership) => ({
        organizationId: membership.organizationId,
        roles: [membership.role.code],
        permissions: effectivePermissions(
          await this.permissions.getRolePermissionCodes(membership.roleId),
          membership.delegatedPermissions,
        ),
      })),
    );
  }
}
