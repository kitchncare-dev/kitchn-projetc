import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Permission, Role } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';

/** Rôle plateforme qui possède implicitement toutes les permissions. */
export const SUPER_ADMIN = 'SUPER_ADMIN';

export interface EffectivePermissions {
  roles: string[];
  permissions: string[];
}

export type RoleWithPermissions = Role & { permissionCodes: string[] };

const ACTIVE_USER_ROLE = { revokedAt: null } as const;
const ACTIVE_ROLE_PERMISSION = { revokedAt: null } as const;

/**
 * Rôles et permissions : seul module autorisé à lire et écrire ces tables.
 * Pas de DELETE (ADR 0006) : un rôle retiré ou une permission retirée est daté (revoked_at).
 */
@Injectable()
export class PermissionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  /** Rôles plateforme actifs d'un compte et leurs permissions, dédupliqués et triés. */
  async getEffectiveForUser(userId: string): Promise<EffectivePermissions> {
    const userRoles = await this.prisma.client.userRole.findMany({
      where: { userId, ...ACTIVE_USER_ROLE },
      select: {
        role: {
          select: {
            code: true,
            permissions: {
              where: ACTIVE_ROLE_PERMISSION,
              select: { permission: { select: { code: true } } },
            },
          },
        },
      },
    });
    const roles = new Set<string>();
    const permissions = new Set<string>();
    for (const { role } of userRoles) {
      roles.add(role.code);
      for (const link of role.permissions)
        permissions.add(link.permission.code);
    }
    return { roles: [...roles].sort(), permissions: [...permissions].sort() };
  }

  /** Permissions actives d'un rôle (rôles d'organisation : utilisé par le module organizations). */
  async getRolePermissionCodes(roleId: string): Promise<string[]> {
    const links = await this.prisma.client.rolePermission.findMany({
      where: { roleId, ...ACTIVE_ROLE_PERMISSION },
      select: { permission: { select: { code: true } } },
    });
    return links.map((link) => link.permission.code).sort();
  }

  /** Permissions par code (celles qui existent) ; à comparer au nombre demandé pour détecter un code inconnu. */
  getPermissionsByCodes(codes: string[]): Promise<Permission[]> {
    return this.prisma.client.permission.findMany({
      where: { code: { in: codes } },
    });
  }

  /** Rôle par code (null s'il n'existe pas). */
  findRoleByCode(code: string): Promise<Role | null> {
    return this.prisma.client.role.findUnique({ where: { code } });
  }

  /** Rôle de référence par code (créé par migration). */
  async getRoleByCode(code: string): Promise<Role> {
    const role = await this.prisma.client.role.findUnique({ where: { code } });
    if (!role) throw new Error(`Rôle de référence absent : ${code}`);
    return role;
  }

  /** Ce compte est-il le dernier super-administrateur actif (rôle actif et compte non suspendu) ? */
  async isLastActiveSuperAdmin(userId: string, tx: Tx): Promise<boolean> {
    const holders = await tx.userRole.findMany({
      where: {
        revokedAt: null,
        role: { code: SUPER_ADMIN },
        user: { status: 'ACTIVE' },
      },
      select: { userId: true },
    });
    return holders.length === 1 && holders[0].userId === userId;
  }

  /** L'utilisateur a-t-il cette permission plateforme ? SUPER_ADMIN les a toutes. */
  async hasPlatformPermission(
    userId: string,
    permission: string,
  ): Promise<boolean> {
    const { roles, permissions } = await this.getEffectiveForUser(userId);
    return roles.includes(SUPER_ADMIN) || permissions.includes(permission);
  }

  async listRoles(): Promise<RoleWithPermissions[]> {
    const roles = await this.prisma.client.role.findMany({
      orderBy: [{ scope: 'asc' }, { code: 'asc' }],
      include: {
        permissions: {
          where: ACTIVE_ROLE_PERMISSION,
          select: { permission: { select: { code: true } } },
        },
      },
    });
    return roles.map(({ permissions, ...role }) => ({
      ...role,
      permissionCodes: permissions.map((link) => link.permission.code).sort(),
    }));
  }

  listPermissions(): Promise<Permission[]> {
    return this.prisma.client.permission.findMany({ orderBy: { code: 'asc' } });
  }

  /** Remplace l'ensemble des permissions d'un rôle (SUPER_ADMIN n'est pas modifiable : il a tout). */
  async setRolePermissions(
    roleId: string,
    permissionCodes: string[],
  ): Promise<RoleWithPermissions> {
    const role = await this.prisma.client.role.findUnique({
      where: { id: roleId },
    });
    if (!role)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Rôle introuvable',
        'role_not_found',
      );
    if (role.code === SUPER_ADMIN) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Le rôle SUPER_ADMIN possède toutes les permissions et ne se modifie pas',
        'role_not_editable',
      );
    }
    const codes = [...new Set(permissionCodes)];
    const permissions = await this.prisma.client.permission.findMany({
      where: { code: { in: codes } },
    });
    if (permissions.length !== codes.length) {
      const known = new Set(permissions.map((permission) => permission.code));
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        `Permission inconnue : ${codes.filter((code) => !known.has(code)).join(', ')}`,
        'unknown_permission',
      );
    }
    const wanted = new Set(permissions.map((permission) => permission.id));
    const now = new Date();
    const previous = await this.getRolePermissionCodes(roleId);
    const next = [...codes].sort();
    await this.prisma.client.$transaction(async (tx) => {
      // Retire les permissions qui ne sont plus voulues (retrait logique)
      await tx.rolePermission.updateMany({
        where: {
          roleId,
          revokedAt: null,
          permissionId: { notIn: [...wanted] },
        },
        data: { revokedAt: now },
      });
      // Ajoute ou réactive les permissions voulues
      for (const permissionId of wanted) {
        await tx.rolePermission.upsert({
          where: { roleId_permissionId: { roleId, permissionId } },
          create: { roleId, permissionId },
          update: { revokedAt: null },
        });
      }
      if (previous.join() !== next.join()) {
        await this.audit.record(
          {
            action: AuditAction.RolePermissionsUpdated,
            resourceType: AuditResource.Role,
            resourceId: roleId,
            before: { role: role.code, permissions: previous },
            after: { role: role.code, permissions: next },
          },
          tx,
        );
      }
    });
    const updated = (await this.listRoles()).find(
      (candidate) => candidate.id === roleId,
    );
    if (!updated)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Rôle introuvable',
        'role_not_found',
      );
    return updated;
  }

  /** Attribue un rôle plateforme (idempotent : rien n'est écrit si le rôle est déjà actif). */
  async assignPlatformRole(
    userId: string,
    roleId: string,
    grantedById: string,
  ): Promise<EffectivePermissions> {
    const role = await this.getPlatformRole(roleId);
    await this.prisma.client.$transaction(async (tx) => {
      const current = await tx.userRole.findUnique({
        where: { userId_roleId: { userId, roleId: role.id } },
      });
      if (current && !current.revokedAt) return;
      if (current) {
        // Réactivation d'un rôle retiré : nouvelle attribution datée
        await tx.userRole.update({
          where: { userId_roleId: { userId, roleId: role.id } },
          data: {
            revokedAt: null,
            revokedById: null,
            grantedAt: new Date(),
            grantedById,
          },
        });
      } else {
        await tx.userRole.create({
          data: { userId, roleId: role.id, grantedById },
        });
      }
      await this.audit.record(
        {
          action: AuditAction.UserRoleGranted,
          resourceType: AuditResource.User,
          resourceId: userId,
          actorUserId: grantedById,
          after: { role: role.code },
        },
        tx,
      );
    });
    return this.getEffectiveForUser(userId);
  }

  /** Retire un rôle plateforme ; le dernier SUPER_ADMIN actif ne peut pas perdre son rôle. */
  async revokePlatformRole(
    userId: string,
    roleId: string,
    revokedById: string,
  ): Promise<EffectivePermissions> {
    const role = await this.getPlatformRole(roleId);
    await this.prisma.client.$transaction(async (tx) => {
      if (role.code === SUPER_ADMIN) {
        const others = await tx.userRole.count({
          where: { roleId: role.id, revokedAt: null, userId: { not: userId } },
        });
        if (others === 0) {
          throw new ApiException(
            HttpStatus.CONFLICT,
            'Impossible de retirer le dernier super-administrateur',
            'last_super_admin',
          );
        }
      }
      const { count } = await tx.userRole.updateMany({
        where: { userId, roleId: role.id, revokedAt: null },
        data: { revokedAt: new Date(), revokedById },
      });
      if (count === 0) {
        throw new ApiException(
          HttpStatus.NOT_FOUND,
          'Cet utilisateur n’a pas ce rôle',
          'user_role_not_found',
        );
      }
      await this.audit.record(
        {
          action: AuditAction.UserRoleRevoked,
          resourceType: AuditResource.User,
          resourceId: userId,
          actorUserId: revokedById,
          before: { role: role.code },
        },
        tx,
      );
    });
    return this.getEffectiveForUser(userId);
  }

  private async getPlatformRole(roleId: string): Promise<Role> {
    const role = await this.prisma.client.role.findUnique({
      where: { id: roleId },
    });
    if (!role)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Rôle introuvable',
        'role_not_found',
      );
    if (role.scope !== 'PLATFORM') {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Seul un rôle plateforme s’attribue ici (les rôles d’organisation viennent avec F04)',
        'role_not_platform',
      );
    }
    return role;
  }
}
