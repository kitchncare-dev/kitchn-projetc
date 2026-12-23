import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import {
  ApiException,
  UNIQUE_VIOLATION,
} from '../../core/errors/api-exceptions.js';
import { type Page, type Paginated } from '../../core/pagination/pagination.js';
import {
  Prisma,
  type Organization,
  type Role,
} from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { checkAddress } from '../geocoding/address-check.js';
import { Geocoder } from '../geocoding/geocoder.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import type {
  CreateOrganizationDto,
  UpdateOrganizationDto,
} from './dto/organization.dto.js';
import type { MemberDto } from './dto/member.dto.js';
import type { MemberPermissionsDto } from './dto/member.dto.js';
import {
  ACTIVE_DELEGATIONS,
  DELEGABLE_PERMISSIONS,
  effectivePermissions,
  OrganizationAccessService,
  type OrganizationAccess,
} from './organization-access.service.js';

/** Rôle donné au créateur d'une organisation, selon son type. */
export const OWNER_ROLE: Record<Organization['type'], string> = {
  CUSTOMER: 'CUSTOMER_OWNER',
  TECHNICIAN: 'TECHNICIAN_OWNER',
};

const SIRET_TAKEN = () =>
  new ApiException(
    HttpStatus.CONFLICT,
    'Une organisation existe déjà avec ce SIRET',
    'siret_taken',
  );

export type OrganizationFields = Omit<UpdateOrganizationDto, 'legal_name'> & {
  legal_name?: string;
};

/** Champs du DTO (snake_case) vers les colonnes Prisma ; undefined = inchangé, null = effacé. */
function toData(fields: OrganizationFields): Prisma.OrganizationUpdateInput {
  return {
    legalName: fields.legal_name?.trim(),
    tradeName:
      fields.trade_name === undefined
        ? undefined
        : fields.trade_name?.trim() || null,
    siret: fields.siret,
    legalForm: fields.legal_form,
    addressLine1: fields.address_line1,
    addressLine2: fields.address_line2,
    postalCode: fields.postal_code,
    city: fields.city,
    countryCode: fields.country_code,
  };
}

/**
 * Organisations et membres (F04). Seul module qui écrit dans organizations et organization_memberships.
 * Le contrôle d'accès est fait avant, par OrganizationAccessGuard ; les listes « mes organisations »
 * sont filtrées ici sur l'utilisateur.
 */
@Injectable()
export class OrganizationsService {
  private readonly logger = new Logger(OrganizationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionsService,
    private readonly access: OrganizationAccessService,
    private readonly audit: AuditService,
    private readonly geocoder: Geocoder,
  ) {}

  /**
   * Vérifie l'adresse du siège avant de l'enregistrer (ADR 0017) quand elle est complète et qu'elle change :
   * introuvable, 422 `address_not_found`. Adresse facultative : non vérifiée tant qu'elle est incomplète.
   */
  private async checkAddress(
    fields: OrganizationFields,
    current?: Pick<
      Organization,
      'addressLine1' | 'addressLine2' | 'postalCode' | 'city' | 'countryCode'
    > | null,
  ): Promise<void> {
    const pick = <T>(value: T | undefined, fallback: T) =>
      value === undefined ? fallback : value;
    const address = {
      addressLine1: pick(fields.address_line1, current?.addressLine1 ?? null),
      addressLine2: pick(fields.address_line2, current?.addressLine2 ?? null),
      postalCode: pick(fields.postal_code, current?.postalCode ?? null),
      city: pick(fields.city, current?.city ?? null),
      countryCode: pick(fields.country_code, current?.countryCode ?? 'FR'),
    };
    if (!address.addressLine1 || !address.postalCode || !address.city) return;
    if (
      current &&
      (Object.keys(address) as (keyof typeof address)[]).every(
        (key) => address[key] === current[key],
      )
    )
      return;
    await checkAddress(
      this.geocoder,
      {
        addressLine1: address.addressLine1,
        addressLine2: address.addressLine2,
        postalCode: address.postalCode,
        city: address.city,
        countryCode: address.countryCode,
      },
      this.logger,
    );
  }

  private readAddress(organizationId: string, tx?: Tx) {
    return (tx ?? this.prisma.client).organization.findUnique({
      where: { id: organizationId },
      select: {
        addressLine1: true,
        addressLine2: true,
        postalCode: true,
        city: true,
        countryCode: true,
      },
    });
  }

  /** Crée l'organisation ; son créateur en devient propriétaire. */
  async create(
    userId: string,
    input: CreateOrganizationDto,
  ): Promise<Organization> {
    await this.checkAddress(input);
    const ownerRole = await this.permissions.getRoleByCode(
      OWNER_ROLE[input.type],
    );
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        const data = toData(input);
        const organization = await tx.organization.create({
          data: {
            ...(data as Prisma.OrganizationCreateWithoutCreatedByInput),
            type: input.type,
            legalName: input.legal_name.trim(),
            createdBy: { connect: { id: userId } },
          },
        });
        await tx.organizationMembership.create({
          data: {
            organizationId: organization.id,
            userId,
            roleId: ownerRole.id,
            grantedById: userId,
          },
        });
        return organization;
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === UNIQUE_VIOLATION
      )
        throw SIRET_TAKEN();
      throw error;
    }
  }

  async update(
    organizationId: string,
    input: UpdateOrganizationDto,
  ): Promise<Organization> {
    // Identité légale d'un technicien : vérifiée par l'administration, modifiable seulement par son dossier (F10)
    const current = await this.prisma.client.organization.findUnique({
      where: { id: organizationId },
      select: {
        technicianStructure: true,
        addressLine1: true,
        addressLine2: true,
        postalCode: true,
        city: true,
        countryCode: true,
      },
    });
    if (
      current?.technicianStructure &&
      (input.legal_name !== undefined ||
        input.siret !== undefined ||
        input.legal_form !== undefined)
    ) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'L’identité légale d’un technicien se modifie depuis son dossier technicien',
        'technician_identity_locked',
      );
    }
    await this.checkAddress(input, current);
    try {
      return await this.prisma.client.organization.update({
        where: { id: organizationId },
        data: toData(input),
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === UNIQUE_VIOLATION
      )
        throw SIRET_TAKEN();
      throw error;
    }
  }

  /**
   * Organisation technicienne (F10, R14) : son créateur en devient propriétaire. Un indépendant y reste seul ; une
   * société de réparation ou un CHR y ajoute ses techniciens. Dans la transaction de l'inscription ; SIRET déjà
   * pris par une autre organisation technicienne : 409.
   */
  async createTechnicianOrganization(
    tx: Tx,
    userId: string,
    structure: 'INDEPENDENT' | 'COMPANY' | 'CHR',
    fields: OrganizationFields & { legal_name: string; siret: string },
  ): Promise<Organization> {
    await this.checkAddress(fields);
    const ownerRole = await this.permissions.getRoleByCode(
      OWNER_ROLE.TECHNICIAN,
    );
    const data = toData(fields);
    const organization = await tx.organization.create({
      data: {
        ...(data as Prisma.OrganizationCreateWithoutCreatedByInput),
        type: 'TECHNICIAN',
        technicianStructure: structure,
        legalName: fields.legal_name.trim(),
        createdBy: { connect: { id: userId } },
      },
    });
    await tx.organizationMembership.create({
      data: {
        organizationId: organization.id,
        userId,
        roleId: ownerRole.id,
        grantedById: userId,
      },
    });
    return organization;
  }

  /** Technicien ajouté à une équipe (société, CHR ; R14) : membre TECHNICIAN_MEMBER, dans la transaction. */
  async addTechnicianMember(
    tx: Tx,
    organizationId: string,
    userId: string,
    grantedById: string,
  ): Promise<void> {
    const role = await this.permissions.getRoleByCode('TECHNICIAN_MEMBER');
    await tx.organizationMembership.create({
      data: { organizationId, userId, roleId: role.id, grantedById },
    });
  }

  /** Technicien retiré de son équipe : appartenance révoquée (retrait logique), dans la transaction. */
  async revokeTechnicianMember(
    tx: Tx,
    organizationId: string,
    userId: string,
    revokedById: string,
  ): Promise<void> {
    await tx.organizationMembership.updateMany({
      where: { organizationId, userId, revokedAt: null },
      data: { revokedAt: new Date(), revokedById },
    });
  }

  /** Identité et coordonnées d'un technicien, modifiées depuis son dossier (F10), dans sa transaction. */
  async updateTechnicianIdentity(
    tx: Tx,
    organizationId: string,
    fields: OrganizationFields,
  ): Promise<Organization> {
    await this.checkAddress(fields, await this.readAddress(organizationId, tx));
    return tx.organization.update({
      where: { id: organizationId },
      data: toData(fields),
    });
  }

  /** Organisations actives de l'utilisateur, avec son rôle et ses permissions dans chacune. */
  async listForUser(
    userId: string,
    page: Page,
  ): Promise<
    Paginated<{
      organization: Organization;
      role: string;
      permissions: string[];
    }>
  > {
    const where = {
      userId,
      revokedAt: null,
      organization: { archivedAt: null },
    };
    const [memberships, total] = await Promise.all([
      this.prisma.client.organizationMembership.findMany({
        where,
        include: { organization: true, role: true, ...ACTIVE_DELEGATIONS },
        orderBy: { createdAt: 'asc' },
        ...page,
      }),
      this.prisma.client.organizationMembership.count({ where }),
    ]);
    const items = await Promise.all(
      memberships.map(async (membership) => ({
        organization: membership.organization,
        role: membership.role.code,
        permissions: effectivePermissions(
          await this.permissions.getRolePermissionCodes(membership.roleId),
          membership.delegatedPermissions,
        ),
      })),
    );
    return { items, total };
  }

  /** Recherche d'organisations (back-office ; RLS : admin:organization.read), de la plus récente à la plus ancienne. */
  async search(
    filters: {
      q?: string;
      type?: Organization['type'];
      status?: Organization['status'];
    },
    page: Page,
  ): Promise<Paginated<Organization>> {
    const q = filters.q?.trim();
    const where: Prisma.OrganizationWhereInput = {
      type: filters.type,
      status: filters.status,
      OR: q
        ? [
            { legalName: { contains: q, mode: 'insensitive' } },
            { tradeName: { contains: q, mode: 'insensitive' } },
            { siret: { startsWith: q } },
            { city: { contains: q, mode: 'insensitive' } },
          ]
        : undefined,
    };
    const [items, total] = await Promise.all([
      this.prisma.client.organization.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.client.organization.count({ where }),
    ]);
    return { items, total };
  }

  /** Organisation par identifiant, dans la limite de ce que la RLS laisse voir (sinon 404). */
  async getById(id: string, tx?: Tx): Promise<Organization> {
    const organization = await (
      tx ?? this.prisma.client
    ).organization.findUnique({ where: { id } });
    if (!organization)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Organisation introuvable',
        'organization_not_found',
      );
    return organization;
  }

  /**
   * Suspend (motif) ou réactive (null) une organisation (back-office). Mise à jour conditionnelle : renvoie false
   * si l'organisation n'était pas dans l'état attendu. Une organisation suspendue reste lisible par ses membres,
   * mais toute écriture y est refusée (OrganizationAccessService).
   */
  async setSuspension(
    id: string,
    suspension: { reason: string } | null,
    tx: Tx,
  ): Promise<boolean> {
    const { count } = await tx.organization.updateMany({
      where: { id, status: suspension ? 'ACTIVE' : 'SUSPENDED' },
      data: suspension
        ? {
            status: 'SUSPENDED',
            suspendedAt: new Date(),
            suspensionReason: suspension.reason,
          }
        : { status: 'ACTIVE', suspendedAt: null, suspensionReason: null },
    });
    return count === 1;
  }

  /** Appartenances actives d'un compte, toutes organisations (back-office ; RLS : admin:user.read). */
  async listMembershipsOfUser(userId: string): Promise<
    {
      organization: Organization;
      role: string;
      memberSince: Date;
    }[]
  > {
    const memberships =
      await this.prisma.client.organizationMembership.findMany({
        where: { userId, revokedAt: null },
        include: { organization: true, role: { select: { code: true } } },
        orderBy: { createdAt: 'asc' },
      });
    return memberships.map((membership) => ({
      organization: membership.organization,
      role: membership.role.code,
      memberSince: membership.createdAt,
    }));
  }

  async listMembers(
    organizationId: string,
    page: Page,
  ): Promise<Paginated<MemberDto>> {
    const where = { organizationId, revokedAt: null };
    const [memberships, total] = await Promise.all([
      this.prisma.client.organizationMembership.findMany({
        where,
        include: { user: true, role: true },
        orderBy: { createdAt: 'asc' },
        ...page,
      }),
      this.prisma.client.organizationMembership.count({ where }),
    ]);
    return {
      items: memberships.map((membership) => ({
        user_id: membership.userId,
        email: membership.user.email,
        first_name: membership.user.firstName,
        last_name: membership.user.lastName,
        role_id: membership.roleId,
        role: membership.role.code,
        member_since: membership.createdAt.toISOString(),
      })),
      total,
    };
  }

  /** Rôle d'organisation (par son code) valide pour ce type d'organisation (sinon 422). */
  async assertRoleForOrganization(
    organization: Organization,
    roleCode: string,
  ): Promise<Role> {
    const role = await this.permissions.findRoleByCode(roleCode);
    if (!role || role.scope !== organization.type) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Ce rôle ne peut pas être attribué dans cette organisation',
        'role_not_allowed',
      );
    }
    return role;
  }

  async changeMemberRole(
    organization: Organization,
    userId: string,
    roleCode: string,
  ): Promise<MemberDto> {
    const role = await this.assertRoleForOrganization(organization, roleCode);
    await this.prisma.client.$transaction(async (tx) => {
      const membership = await this.getActiveMembership(
        tx,
        organization.id,
        userId,
      );
      if (membership.roleId !== role.id) {
        await this.assertNotLastOwner(
          tx,
          organization,
          userId,
          membership.roleId,
        );
        await tx.organizationMembership.update({
          where: { id: membership.id },
          data: { roleId: role.id },
        });
        await this.audit.record(
          {
            action: AuditAction.MemberRoleChanged,
            resourceType: AuditResource.User,
            resourceId: userId,
            organizationId: organization.id,
            before: { role: membership.role.code },
            after: { role: role.code },
          },
          tx,
        );
      }
    });
    const page = await this.listMembers(organization.id, {
      take: 1000,
      skip: 0,
    });
    const member = page.items.find((item) => item.user_id === userId);
    if (!member)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Membre introuvable',
        'member_not_found',
      );
    return member;
  }

  /** Retrait logique d'un membre ; ses accès aux établissements sont retirés aussi. */
  async revokeMember(
    organization: Organization,
    userId: string,
    revokedById: string,
  ): Promise<void> {
    const now = new Date();
    await this.prisma.client.$transaction(async (tx) => {
      const membership = await this.getActiveMembership(
        tx,
        organization.id,
        userId,
      );
      await this.assertNotLastOwner(
        tx,
        organization,
        userId,
        membership.roleId,
      );
      await tx.organizationMembership.update({
        where: { id: membership.id },
        data: { revokedAt: now, revokedById },
      });
      await tx.establishmentMembership.updateMany({
        where: {
          userId,
          revokedAt: null,
          establishment: { organizationId: organization.id },
        },
        data: { revokedAt: now },
      });
      // Les droits délégués tombent avec l'appartenance (non rendus si la personne revient)
      await tx.organizationMemberPermission.updateMany({
        where: { membershipId: membership.id, revokedAt: null },
        data: { revokedAt: now, revokedById },
      });
      await this.audit.record(
        {
          action: AuditAction.MemberRevoked,
          resourceType: AuditResource.User,
          resourceId: userId,
          actorUserId: revokedById,
          organizationId: organization.id,
          before: { role: membership.role.code },
        },
        tx,
      );
    });
  }

  /** Permissions d'un membre : celles de son rôle, celles qui lui sont déléguées, et celles qu'on peut lui déléguer. */
  async getMemberPermissions(
    organization: Organization,
    userId: string,
  ): Promise<MemberPermissionsDto> {
    const membership =
      await this.prisma.client.organizationMembership.findUnique({
        where: {
          organizationId_userId: { organizationId: organization.id, userId },
        },
        include: { role: true, ...ACTIVE_DELEGATIONS },
      });
    if (!membership || membership.revokedAt) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Membre introuvable',
        'member_not_found',
      );
    }
    const rolePermissions = await this.permissions.getRolePermissionCodes(
      membership.roleId,
    );
    return {
      user_id: userId,
      role: membership.role.code,
      role_permissions: rolePermissions,
      delegated_permissions: membership.delegatedPermissions
        .map((link) => link.permission.code)
        .sort(),
      effective_permissions: effectivePermissions(
        rolePermissions,
        membership.delegatedPermissions,
      ),
      delegable_permissions: [...DELEGABLE_PERMISSIONS],
    };
  }

  /**
   * Définit les permissions déléguées à un membre (ensemble complet). On ne délègue que des permissions
   * délégables (422) que son propre rôle donne (403) : pas de délégation en cascade. Audité.
   */
  async setMemberPermissions(
    access: OrganizationAccess,
    userId: string,
    codes: string[],
    actorId: string,
  ): Promise<MemberPermissionsDto> {
    const wanted = [...new Set(codes)].sort();
    const notDelegable = wanted.filter(
      (code) => !(DELEGABLE_PERMISSIONS as readonly string[]).includes(code),
    );
    if (notDelegable.length > 0) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        `Permission non délégable : ${notDelegable.join(', ')}`,
        'permission_not_delegable',
      );
    }
    const before = await this.getMemberPermissions(access.organization, userId);
    const added = wanted.filter(
      (code) => !before.delegated_permissions.includes(code),
    );
    if (added.some((code) => !access.rolePermissions.has(code))) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'On ne peut déléguer qu’une permission que son propre rôle donne',
        'cannot_delegate_permission',
      );
    }
    const permissions = await this.permissions.getPermissionsByCodes(wanted);
    const now = new Date();
    await this.prisma.client.$transaction(async (tx) => {
      const membership = await this.getActiveMembership(
        tx,
        access.organization.id,
        userId,
      );
      await tx.organizationMemberPermission.updateMany({
        where: {
          membershipId: membership.id,
          revokedAt: null,
          permissionId: {
            notIn: permissions.map((permission) => permission.id),
          },
        },
        data: { revokedAt: now, revokedById: actorId },
      });
      for (const permission of permissions) {
        await tx.organizationMemberPermission.upsert({
          where: {
            membershipId_permissionId: {
              membershipId: membership.id,
              permissionId: permission.id,
            },
          },
          create: {
            membershipId: membership.id,
            permissionId: permission.id,
            organizationId: access.organization.id,
            grantedById: actorId,
          },
          update: {},
        });
        // Délégation retirée puis redonnée : nouvelle attribution datée
        await tx.organizationMemberPermission.updateMany({
          where: {
            membershipId: membership.id,
            permissionId: permission.id,
            revokedAt: { not: null },
          },
          data: {
            revokedAt: null,
            revokedById: null,
            grantedAt: now,
            grantedById: actorId,
          },
        });
      }
      if (before.delegated_permissions.join() !== wanted.join()) {
        await this.audit.record(
          {
            action: AuditAction.MemberPermissionsUpdated,
            resourceType: AuditResource.User,
            resourceId: userId,
            actorUserId: actorId,
            organizationId: access.organization.id,
            before: { delegated_permissions: before.delegated_permissions },
            after: { delegated_permissions: wanted },
          },
          tx,
        );
      }
    });
    return this.getMemberPermissions(access.organization, userId);
  }

  /**
   * Ajoute (ou réactive) un membre : utilisé à l'acceptation d'une invitation.
   * Un membre actif garde son appartenance, avec le rôle de l'invitation.
   */
  async addMember(
    tx: Tx,
    organizationId: string,
    userId: string,
    roleId: string,
    grantedById: string,
  ): Promise<void> {
    await tx.organizationMembership.upsert({
      where: { organizationId_userId: { organizationId, userId } },
      create: { organizationId, userId, roleId, grantedById },
      update: { roleId, grantedById, revokedAt: null, revokedById: null },
    });
  }

  async isActiveMember(
    organizationId: string,
    userId: string,
  ): Promise<boolean> {
    return (await this.access.resolve(userId, organizationId)) !== null;
  }

  private async getActiveMembership(
    tx: Tx,
    organizationId: string,
    userId: string,
  ) {
    const membership = await tx.organizationMembership.findUnique({
      where: { organizationId_userId: { organizationId, userId } },
      include: { role: { select: { code: true } } },
    });
    if (!membership || membership.revokedAt) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Membre introuvable',
        'member_not_found',
      );
    }
    return membership;
  }

  /** Une organisation garde toujours au moins un propriétaire actif. */
  private async assertNotLastOwner(
    tx: Tx,
    organization: Organization,
    userId: string,
    currentRoleId: string,
  ) {
    const ownerRole = await this.permissions.getRoleByCode(
      OWNER_ROLE[organization.type],
    );
    if (currentRoleId !== ownerRole.id) return;
    const otherOwners = await tx.organizationMembership.count({
      where: {
        organizationId: organization.id,
        roleId: ownerRole.id,
        revokedAt: null,
        userId: { not: userId },
      },
    });
    if (otherOwners === 0) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'L’organisation doit garder au moins un propriétaire',
        'last_owner',
      );
    }
  }
}
