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
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  type ApiBodyOptions,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';
import { MAX_FILE_BYTES } from '../files/file-type.js';
import type { UploadedFileData } from '../files/files.service.js';
import {
  SPARE_PART_MANAGE,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { DownloadLinkDto } from '../technicians/dto/technician.dto.js';
import {
  CreateSparePartDto,
  ListOwnSparePartsQueryDto,
  OwnSparePartDto,
  OwnSparePartsDto,
  SearchSparePartsQueryDto,
  SparePartContactDto,
  SparePartDto,
  SparePartsPageDto,
  UpdateSparePartDto,
} from './dto/spare-part.dto.js';
import { SparePartsService } from './spare-parts.service.js';

const PHOTO_BODY: ApiBodyOptions = {
  schema: {
    type: 'object',
    required: ['file'],
    properties: { file: { type: 'string', format: 'binary' } },
  },
};

/** Pièces proposées par le service technique d'un CHR (F31) : gestion par son propriétaire. */
@ApiTags('pièces détachées')
@ApiBearerAuth()
@Controller('v1/organizations/:id/spare-parts')
export class OrganizationSparePartsController {
  constructor(private readonly parts: SparePartsService) {}

  @Get()
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @ApiOperation({
    summary:
      'Pièces proposées par son service technique de CHR (409 spare_parts_chr_only pour une autre structure)',
  })
  @ApiOkResponse({ type: OwnSparePartsDto })
  list(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Query() query: ListOwnSparePartsQueryDto,
  ): Promise<OwnSparePartsDto> {
    return this.parts.listOwn(access, query);
  }

  @Post()
  @Idempotent()
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @ApiOperation({
    summary:
      'Proposer une pièce : visible de tout utilisateur connecté une fois le dossier du CHR accepté (Idempotency-Key)',
  })
  @ApiCreatedResponse({ type: OwnSparePartDto })
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Body() body: CreateSparePartDto,
  ): Promise<OwnSparePartDto> {
    return this.parts.create(access, auth.userId, body);
  }

  @Patch(':partId')
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @ApiOperation({ summary: 'Modifier une pièce (quantité, prix, contact…)' })
  @ApiOkResponse({ type: OwnSparePartDto })
  update(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('partId', UUID_PARAM) partId: string,
    @Body() body: UpdateSparePartDto,
  ): Promise<OwnSparePartDto> {
    return this.parts.update(access, auth.userId, partId, body);
  }

  @Post(':partId/withdraw')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @ApiOperation({
    summary: 'Retirer une pièce (vendue, utilisée) : elle disparaît pour tous',
  })
  @ApiNoContentResponse()
  async withdraw(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('partId', UUID_PARAM) partId: string,
  ): Promise<void> {
    await this.parts.withdraw(access, auth.userId, partId);
  }

  @Put(':partId/photo')
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 0 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody(PHOTO_BODY)
  @ApiOperation({ summary: 'Déposer ou remplacer la photo de la pièce' })
  @ApiOkResponse({ type: OwnSparePartDto })
  setPhoto(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('partId', UUID_PARAM) partId: string,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<OwnSparePartDto> {
    return this.parts.setPhoto(access, auth.userId, partId, file);
  }

  @Delete(':partId/photo')
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @ApiOperation({ summary: 'Retirer la photo de la pièce' })
  @ApiOkResponse({ type: OwnSparePartDto })
  removePhoto(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('partId', UUID_PARAM) partId: string,
  ): Promise<OwnSparePartDto> {
    return this.parts.removePhoto(access, partId);
  }
}

/** Recherche de pièces par tout utilisateur connecté (techniciens et restaurateurs). */
@ApiTags('pièces détachées')
@ApiBearerAuth()
@Controller('v1/spare-parts')
export class SparePartsController {
  constructor(private readonly parts: SparePartsService) {}

  @Get()
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Chercher une pièce : les plus proches de sa zone d’intervention d’abord (technicien), sinon les plus récentes',
  })
  @ApiOkResponse({ type: SparePartsPageDto })
  search(
    @CurrentAuth() auth: AuthContext,
    @Query() query: SearchSparePartsQueryDto,
  ): Promise<SparePartsPageDto> {
    return this.parts.search(auth.userId, query);
  }

  @Get(':partId')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Détail d’une pièce (sans les coordonnées)' })
  @ApiOkResponse({ type: SparePartDto })
  get(
    @CurrentAuth() auth: AuthContext,
    @Param('partId', UUID_PARAM) partId: string,
  ): Promise<SparePartDto> {
    return this.parts.get(auth.userId, partId);
  }

  @Get(':partId/contact')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Coordonnées pour obtenir la pièce : contact, téléphone, lieu de retrait',
  })
  @ApiOkResponse({ type: SparePartContactDto })
  contact(
    @Param('partId', UUID_PARAM) partId: string,
  ): Promise<SparePartContactDto> {
    return this.parts.contact(partId);
  }

  @Get(':partId/photo')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Lien temporaire (5 minutes) vers la photo' })
  @ApiOkResponse({ type: DownloadLinkDto })
  photo(@Param('partId', UUID_PARAM) partId: string): Promise<DownloadLinkDto> {
    return this.parts.photoLink(partId);
  }
}
