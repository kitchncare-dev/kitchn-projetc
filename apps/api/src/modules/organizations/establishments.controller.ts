import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import {
  ApiBearerAuth,
  ApiBody,
  ApiConsumes,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { toPage } from '../../core/pagination/pagination.js';
import { MAX_FILE_BYTES } from '../files/file-type.js';
import type { UploadedFileData } from '../files/files.service.js';
import {
  AccessPhotoLinkDto,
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

  @Put('establishments/:id/access-photo')
  @RequireOrganizationPermission('establishment.update', 'establishment')
  // Garde d'accès d'abord, puis lecture du fichier en mémoire, limitée à 10 Mo
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG, WebP ou HEIC, 10 Mo au plus',
        },
      },
    },
  })
  @ApiOperation({
    summary:
      'Ajouter ou remplacer la photo d’accès (entrée, accueil…), montrée au technicien affecté',
  })
  @ApiOkResponse({ type: EstablishmentDto })
  async setAccessPhoto(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<EstablishmentDto> {
    return EstablishmentDto.from(
      await this.establishments.setAccessPhoto(id, auth.userId, file),
    );
  }

  @Delete('establishments/:id/access-photo')
  @RequireOrganizationPermission('establishment.update', 'establishment')
  @ApiOperation({
    summary:
      'Retirer la photo d’accès (les demandes déjà envoyées la gardent)',
  })
  @ApiOkResponse({ type: EstablishmentDto })
  async removeAccessPhoto(
    @Param('id', UUID_PARAM) id: string,
  ): Promise<EstablishmentDto> {
    return EstablishmentDto.from(
      await this.establishments.removeAccessPhoto(id),
    );
  }

  @Get('establishments/:id/access-photo')
  @RequireOrganizationPermission('establishment.read', 'establishment')
  @ApiOperation({
    summary: 'Lien temporaire (5 minutes) vers la photo d’accès',
  })
  @ApiOkResponse({ type: AccessPhotoLinkDto })
  async accessPhoto(
    @Param('id', UUID_PARAM) id: string,
  ): Promise<AccessPhotoLinkDto> {
    const link = await this.establishments.accessPhotoLink(id);
    return { url: link.url, expires_at: link.expiresAt.toISOString() };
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
