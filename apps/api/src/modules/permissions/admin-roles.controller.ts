import {
  Body,
  Controller,
  Delete,
  Get,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { RequirePermission } from '../../core/auth/permissions.decorator.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { UsersService } from '../users/users.service.js';
import {
  AssignRoleDto,
  PermissionDto,
  RoleDto,
  SetRolePermissionsDto,
  UserRolesDto,
} from './dto/admin-roles.dto.js';
import { PermissionsService } from './permissions.service.js';

/** Back-office : rôles plateforme et permissions (F03). Rôles d'organisation : F04. */
@ApiTags('administration : rôles')
@ApiBearerAuth()
@Controller('v1/admin')
export class AdminRolesController {
  constructor(
    private readonly permissions: PermissionsService,
    private readonly users: UsersService,
  ) {}

  @Get('roles')
  @RequirePermission('admin:role.read')
  @ApiOperation({ summary: 'Lister les rôles et leurs permissions' })
  @ApiOkResponse({ type: [RoleDto] })
  async roles(): Promise<RoleDto[]> {
    return (await this.permissions.listRoles()).map((role) =>
      RoleDto.from(role),
    );
  }

  @Get('permissions')
  @RequirePermission('admin:role.read')
  @ApiOperation({ summary: 'Lister les permissions' })
  @ApiOkResponse({ type: [PermissionDto] })
  async permissionList(): Promise<PermissionDto[]> {
    return (await this.permissions.listPermissions()).map((permission) =>
      PermissionDto.from(permission),
    );
  }

  @Put('roles/:id/permissions')
  @RequirePermission('admin:role.update')
  @ApiOperation({ summary: 'Définir l’ensemble des permissions d’un rôle' })
  @ApiOkResponse({ type: RoleDto })
  async setRolePermissions(
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SetRolePermissionsDto,
  ): Promise<RoleDto> {
    return RoleDto.from(
      await this.permissions.setRolePermissions(id, body.permission_codes),
    );
  }

  @Post('users/:id/roles')
  @RequirePermission('admin:role.assign')
  @ApiOperation({
    summary: 'Attribuer un rôle plateforme à un utilisateur (idempotent)',
  })
  @ApiCreatedResponse({ type: UserRolesDto })
  async assignRole(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) userId: string,
    @Body() body: AssignRoleDto,
  ): Promise<UserRolesDto> {
    await this.users.getById(userId);
    const effective = await this.permissions.assignPlatformRole(
      userId,
      body.role_id,
      auth.userId,
    );
    return { user_id: userId, ...effective };
  }

  @Delete('users/:id/roles/:roleId')
  @RequirePermission('admin:role.assign')
  @ApiOperation({
    summary:
      'Retirer un rôle plateforme (le dernier super-administrateur est protégé)',
  })
  @ApiOkResponse({ type: UserRolesDto })
  async revokeRole(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) userId: string,
    @Param('roleId', new ParseUUIDPipe()) roleId: string,
  ): Promise<UserRolesDto> {
    if (userId === auth.userId) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Un administrateur ne retire pas ses propres rôles',
        'cannot_revoke_own_role',
      );
    }
    const effective = await this.permissions.revokePlatformRole(
      userId,
      roleId,
      auth.userId,
    );
    return { user_id: userId, ...effective };
  }
}
