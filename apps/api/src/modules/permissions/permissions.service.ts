import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';

export interface EffectivePermissions {
  roles: string[];
  permissions: string[];
}

/** Rôles et permissions : seul module autorisé à lire ces tables. */
@Injectable()
export class PermissionsService {
  constructor(private readonly prisma: PrismaService) {}

  /** Rôles plateforme et permissions d'un compte, dédupliqués et triés. */
  async getEffectiveForUser(userId: string): Promise<EffectivePermissions> {
    const userRoles = await this.prisma.client.userRole.findMany({
      where: { userId },
      select: {
        role: {
          select: {
            code: true,
            permissions: { select: { permission: { select: { code: true } } } },
          },
        },
      },
    });
    const roles = new Set<string>();
    const permissions = new Set<string>();
    for (const { role } of userRoles) {
      roles.add(role.code);
      for (const link of role.permissions) permissions.add(link.permission.code);
    }
    return { roles: [...roles].sort(), permissions: [...permissions].sort() };
  }
}
