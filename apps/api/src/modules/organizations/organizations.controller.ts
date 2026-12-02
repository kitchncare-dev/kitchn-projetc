import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import {
  PaginationQueryDto,
  toPage,
} from '../../core/pagination/pagination.js';
import {
  ChangeMemberRoleDto,
  InvitationDto,
  InviteMemberDto,
  MemberDto,
  MemberPermissionsDto,
  PaginatedMembersDto,
  SetMemberPermissionsDto,
} from './dto/member.dto.js';
import {
  OrganizationDto,
  UpdateOrganizationDto,
} from './dto/organization.dto.js';
import { InvitationsService } from './invitations.service.js';
import type { OrganizationAccess } from './organization-access.service.js';
import { OrganizationsService } from './organizations.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from './require-organization-permission.decorator.js';

@ApiTags('organisations')
@ApiBearerAuth()
@Controller('v1/organizations/:id')
export class OrganizationsController {
  constructor(
    private readonly organizations: OrganizationsService,
    private readonly invitations: InvitationsService,
  ) {}

  @Get()
  @RequireOrganizationPermission('organization.read')
  @ApiOperation({ summary: 'Détail d’une organisation' })
  @ApiOkResponse({ type: OrganizationDto })
  get(
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): OrganizationDto {
    return OrganizationDto.from(access.organization);
  }

  @Patch()
  @RequireOrganizationPermission('organization.update')
  @ApiOperation({ summary: 'Modifier les informations de l’organisation' })
  @ApiOkResponse({ type: OrganizationDto })
  async update(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Body() body: UpdateOrganizationDto,
  ): Promise<OrganizationDto> {
    return OrganizationDto.from(
      await this.organizations.update(access.organization.id, body),
    );
  }

  @Get('members')
  @RequireOrganizationPermission('organization.read')
  @ApiOperation({ summary: 'Membres actifs de l’organisation' })
  @ApiOkResponse({ type: PaginatedMembersDto })
  members(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedMembersDto> {
    return this.organizations.listMembers(
      access.organization.id,
      toPage(query),
    );
  }

  @Patch('members/:userId')
  @RequireOrganizationPermission('organization.manage_members')
  @ApiOperation({
    summary:
      'Changer le rôle d’un membre (l’organisation garde au moins un propriétaire)',
  })
  @ApiOkResponse({ type: MemberDto })
  changeRole(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('userId', UUID_PARAM) userId: string,
    @Body() body: ChangeMemberRoleDto,
  ): Promise<MemberDto> {
    return this.organizations.changeMemberRole(
      access.organization,
      userId,
      body.role,
    );
  }

  @Get('members/:userId/permissions')
  @RequireOrganizationPermission('organization.read')
  @ApiOperation({
    summary:
      'Permissions d’un membre : celles de son rôle, celles qui lui sont déléguées, celles qu’on peut déléguer',
  })
  @ApiOkResponse({ type: MemberPermissionsDto })
  memberPermissions(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('userId', UUID_PARAM) userId: string,
  ): Promise<MemberPermissionsDto> {
    return this.organizations.getMemberPermissions(access.organization, userId);
  }

  @Put('members/:userId/permissions')
  @RequireOrganizationPermission('organization.manage_members')
  @ApiOperation({
    summary:
      'Déléguer des permissions à un membre en plus de son rôle (ex. equipment.manage), audité',
  })
  @ApiOkResponse({ type: MemberPermissionsDto })
  setMemberPermissions(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('userId', UUID_PARAM) userId: string,
    @Body() body: SetMemberPermissionsDto,
  ): Promise<MemberPermissionsDto> {
    return this.organizations.setMemberPermissions(
      access,
      userId,
      body.delegated_permissions,
      auth.userId,
    );
  }

  @Post('members/:userId/revoke')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationPermission('organization.manage_members')
  @ApiOperation({
    summary:
      'Retirer un membre (retrait logique ; ses accès aux établissements aussi)',
  })
  @ApiNoContentResponse()
  revoke(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('userId', UUID_PARAM) userId: string,
  ): Promise<void> {
    return this.organizations.revokeMember(
      access.organization,
      userId,
      auth.userId,
    );
  }

  @Get('invitations')
  @RequireOrganizationPermission('organization.manage_members')
  @ApiOperation({ summary: 'Invitations en attente de l’organisation' })
  @ApiOkResponse({ type: [InvitationDto] })
  pendingInvitations(
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): Promise<InvitationDto[]> {
    return this.invitations.listPendingForOrganization(access.organization.id);
  }

  @Post('invitations')
  @RequireOrganizationPermission('organization.manage_members')
  @ApiOperation({
    summary: 'Inviter une adresse e-mail avec un rôle',
    description:
      'Valable 14 jours. Le compte qui porte cette adresse voit l’invitation dans GET /v1/me/invitations.',
  })
  @ApiCreatedResponse({ type: InvitationDto })
  invite(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Body() body: InviteMemberDto,
  ): Promise<InvitationDto> {
    return this.invitations.invite(
      access.organization,
      body.email,
      body.role,
      auth.userId,
    );
  }
}
