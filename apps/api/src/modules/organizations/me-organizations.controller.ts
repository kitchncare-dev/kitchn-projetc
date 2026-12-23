import { Body, Controller, Get, Post, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import {
  AllowedWithTemporaryPassword,
  AuthenticatedOnly,
} from '../../core/auth/permissions.decorator.js';
import {
  PaginationQueryDto,
  toPage,
} from '../../core/pagination/pagination.js';
import { MyPermissionsDto } from '../permissions/dto/my-permissions.dto.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import { InvitationDto } from './dto/member.dto.js';
import {
  CreateOrganizationDto,
  MyOrganizationDto,
  OrganizationDto,
  PaginatedMyOrganizationsDto,
} from './dto/organization.dto.js';
import { InvitationsService } from './invitations.service.js';
import { OrganizationAccessService } from './organization-access.service.js';
import { OrganizationsService } from './organizations.service.js';

/** Routes de l'utilisateur connecté sur ses organisations, ses invitations et ses permissions. */
@AuthenticatedOnly()
@ApiTags('organisations')
@ApiBearerAuth()
@Controller('v1')
export class MeOrganizationsController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly invitations: InvitationsService,
    private readonly access: OrganizationAccessService,
    private readonly permissions: PermissionsService,
  ) {}

  @Post('organizations')
  @ApiOperation({
    summary: 'Créer une organisation (le créateur en devient propriétaire)',
  })
  @ApiCreatedResponse({ type: OrganizationDto })
  async create(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreateOrganizationDto,
  ): Promise<OrganizationDto> {
    return OrganizationDto.from(
      await this.organizations.create(auth.userId, body),
    );
  }

  @AllowedWithTemporaryPassword()
  @Get('me/organizations')
  @ApiOperation({
    summary: 'Ses organisations, avec son rôle et ses permissions dans chacune',
  })
  @ApiOkResponse({ type: PaginatedMyOrganizationsDto })
  async mine(
    @CurrentAuth() auth: AuthContext,
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedMyOrganizationsDto> {
    const page = await this.organizations.listForUser(
      auth.userId,
      toPage(query),
    );
    return {
      items: page.items.map(
        ({ organization, role, permissions }): MyOrganizationDto =>
          Object.assign(OrganizationDto.from(organization), {
            role,
            permissions,
          }),
      ),
      total: page.total,
    };
  }

  @Get('me/invitations')
  @ApiOperation({
    summary: 'Invitations en attente adressées à son adresse e-mail',
  })
  @ApiOkResponse({ type: [InvitationDto] })
  myInvitations(@CurrentAuth() auth: AuthContext): Promise<InvitationDto[]> {
    return this.invitations.listPendingForUser(auth.userId);
  }

  @AllowedWithTemporaryPassword()
  @Get('me/permissions')
  @ApiOperation({
    summary: 'Ses rôles et permissions : plateforme et par organisation',
  })
  @ApiOkResponse({ type: MyPermissionsDto })
  async myPermissions(
    @CurrentAuth() auth: AuthContext,
  ): Promise<MyPermissionsDto> {
    const [platform, organizations] = await Promise.all([
      this.permissions.getEffectiveForUser(auth.userId),
      this.access.listForUser(auth.userId),
    ]);
    return {
      platform,
      organizations: organizations.map((entry) => ({
        organization_id: entry.organizationId,
        roles: entry.roles,
        permissions: entry.permissions,
      })),
    };
  }
}
