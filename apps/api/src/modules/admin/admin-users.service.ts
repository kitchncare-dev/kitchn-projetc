import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthService } from '../auth/auth.service.js';
import { OrganizationsService } from '../organizations/organizations.service.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import { UsersService, type UserSearch } from '../users/users.service.js';
import { AdminUserDto, type AdminUserDetailDto } from './dto/admin-user.dto.js';

/**
 * Back-office des comptes (F06). N'écrit dans aucune table lui-même : il orchestre les services
 * propriétaires (users, auth, audit) dans une même transaction.
 */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly permissions: PermissionsService,
    private readonly organizations: OrganizationsService,
    private readonly audit: AuditService,
  ) {}

  /** Recherche de comptes, avec la dernière activité de chacun. */
  async search(
    filters: UserSearch,
    page: Page,
  ): Promise<Paginated<AdminUserDto>> {
    const found = await this.users.search(filters, page);
    const activity = await this.auth.lastActivityOf(
      found.items.map((user) => user.id),
    );
    return {
      items: found.items.map((user) =>
        AdminUserDto.fromUser(user, activity.get(user.id)),
      ),
      total: found.total,
    };
  }

  async detail(userId: string): Promise<AdminUserDetailDto> {
    const user = await this.users.getById(userId);
    const [effective, memberships, sessions, activity] = await Promise.all([
      this.permissions.getEffectiveForUser(userId),
      this.organizations.listMembershipsOfUser(userId),
      this.auth.listOpenSessions(userId),
      this.auth.lastActivityOf([userId]),
    ]);
    return Object.assign(
      {},
      AdminUserDto.fromUser(user, activity.get(userId)),
      {
        platform_roles: effective.roles,
        organizations: memberships.map((membership) => ({
          organization_id: membership.organization.id,
          legal_name: membership.organization.legalName,
          type: membership.organization.type,
          status: membership.organization.status,
          role: membership.role,
          member_since: membership.memberSince.toISOString(),
        })),
        sessions,
      },
    );
  }

  /** Suspend un compte et ferme toutes ses sessions (effet immédiat : la garde refuse ses jetons). */
  async suspend(
    actorId: string,
    userId: string,
    reason: string,
  ): Promise<AdminUserDetailDto> {
    if (actorId === userId) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Un administrateur ne suspend pas son propre compte',
        'cannot_suspend_self',
      );
    }
    await this.prisma.client.$transaction(async (tx) => {
      await this.users.getById(userId, tx);
      if (await this.permissions.isLastActiveSuperAdmin(userId, tx)) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Impossible de suspendre le dernier super-administrateur actif',
          'last_super_admin',
        );
      }
      if (!(await this.users.setSuspension(userId, { reason }, tx))) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Ce compte est déjà suspendu',
          'user_already_suspended',
        );
      }
      const revokedSessions = await this.auth.revokeAllSessions(
        userId,
        'account_suspended',
        tx,
      );
      await this.audit.record(
        {
          action: AuditAction.UserSuspended,
          resourceType: AuditResource.User,
          resourceId: userId,
          actorUserId: actorId,
          before: { status: 'ACTIVE' },
          after: { status: 'SUSPENDED', revoked_sessions: revokedSessions },
          reason,
        },
        tx,
      );
    });
    return this.detail(userId);
  }

  /** Réactive un compte suspendu ; ses sessions restent fermées (il se reconnecte). */
  async reactivate(
    actorId: string,
    userId: string,
    reason: string,
  ): Promise<AdminUserDetailDto> {
    await this.prisma.client.$transaction(async (tx) => {
      await this.users.getById(userId, tx);
      if (!(await this.users.setSuspension(userId, null, tx))) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Ce compte n’est pas suspendu',
          'user_not_suspended',
        );
      }
      await this.audit.record(
        {
          action: AuditAction.UserReactivated,
          resourceType: AuditResource.User,
          resourceId: userId,
          actorUserId: actorId,
          before: { status: 'SUSPENDED' },
          after: { status: 'ACTIVE' },
          reason,
        },
        tx,
      );
    });
    return this.detail(userId);
  }
}
