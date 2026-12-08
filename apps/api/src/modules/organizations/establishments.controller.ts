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
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { toPage } from '../../core/pagination/pagination.js';
import {
  CreateEstablishmentDto,
  EstablishmentDto,
  EstablishmentMembersDto,
  ListEstablishmentsQueryDto,
  PaginatedEstablishmentsDto,
  SetEstablishmentMembersDto,
  UpdateEstablishmentDto,
} from './dto/establishment.dto.js';
import { EstablishmentsService } from './establishments.service.js';
import type { OrganizationAccess } from './organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from './require-organization-permission.decorator.js';

@ApiTags('établissements')
@ApiBearerAuth()
@Controller('v1')
export class EstablishmentsController {
  constructor(private readonly establishments: EstablishmentsService) {}

  @Get('organizations/:id/establishments')
  @RequireOrganizationPermission('establishment.read')
  @ApiOperation({
    summary: 'Établissements de l’organisation (ceux auxquels on a accès)',
  })
  @ApiOkResponse({ type: PaginatedEstablishmentsDto })
  async list(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Query() query: ListEstablishmentsQueryDto,
  ): Promise<PaginatedEstablishmentsDto> {
    const page = await this.establishments.list(
      access,
      auth.userId,
      toPage(query),
      query.include_archived ?? false,
    );
    return {
      items: page.items.map((establishment) =>
        EstablishmentDto.from(establishment),
      ),
      total: page.total,
    };
  }

  @Post('organizations/:id/establishments')
  @RequireOrganizationPermission('establishment.create')
  @ApiOperation({
    summary: 'Créer un établissement (organisation cliente uniquement)',
  })
  @ApiCreatedResponse({ type: EstablishmentDto })
  async create(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Body() body: CreateEstablishmentDto,
  ): Promise<EstablishmentDto> {
    return EstablishmentDto.from(
      await this.establishments.create(access, auth.userId, body),
    );
  }

  @Get('establishments/:id')
  @RequireOrganizationPermission('establishment.read', 'establishment')
  @ApiOperation({ summary: 'Détail d’un établissement' })
  @ApiOkResponse({ type: EstablishmentDto })
  async get(@Param('id', UUID_PARAM) id: string): Promise<EstablishmentDto> {
    return EstablishmentDto.from(await this.establishments.get(id));
  }

  @Patch('establishments/:id')
  @RequireOrganizationPermission('establishment.update', 'establishment')
  @ApiOperation({ summary: 'Modifier un établissement' })
  @ApiOkResponse({ type: EstablishmentDto })
  async update(
    @Param('id', UUID_PARAM) id: string,
    @Body() body: UpdateEstablishmentDto,
  ): Promise<EstablishmentDto> {
    return EstablishmentDto.from(await this.establishments.update(id, body));
  }

  @Post('establishments/:id/archive')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission('establishment.update', 'establishment')
  @ApiOperation({ summary: 'Archiver un établissement (historique conservé)' })
  @ApiOkResponse({ type: EstablishmentDto })
  async archive(
    @Param('id', UUID_PARAM) id: string,
  ): Promise<EstablishmentDto> {
    return EstablishmentDto.from(await this.establishments.archive(id));
  }

  @Get('establishments/:id/members')
  @RequireOrganizationPermission('organization.manage_members', 'establishment')
  @ApiOperation({
    summary: 'Membres ayant accès à l’établissement',
    description:
      'Membres actifs à qui l’établissement est attribué. Ceux qui ont « establishment.access_all » voient aussi l’établissement sans y figurer.',
  })
  @ApiOkResponse({ type: EstablishmentMembersDto })
  async listMembers(
    @Param('id', UUID_PARAM) id: string,
  ): Promise<EstablishmentMembersDto> {
    return {
      establishment_id: id,
      user_ids: await this.establishments.listMembers(id),
    };
  }

  @Put('establishments/:id/members')
  @RequireOrganizationPermission('organization.manage_members', 'establishment')
  @ApiOperation({
    summary: 'Définir les membres ayant accès à l’établissement',
  })
  @ApiOkResponse({ type: EstablishmentMembersDto })
  async setMembers(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: SetEstablishmentMembersDto,
  ): Promise<EstablishmentMembersDto> {
    return {
      establishment_id: id,
      user_ids: await this.establishments.setMembers(
        access,
        id,
        body.user_ids,
        auth.userId,
      ),
    };
  }
}
