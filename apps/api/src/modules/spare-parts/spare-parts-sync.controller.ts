import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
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
import type { UploadedFileData } from '../files/files.service.js';
import {
  SPARE_PART_MANAGE,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
} from '../organizations/require-organization-permission.decorator.js';
import {
  ImportSparePartsQueryDto,
  SparePartImportReportDto,
  SparePartImportSettingsDto,
  SparePartIntegrationDto,
  SparePartSyncTokenDto,
  SyncSparePartsDto,
} from './dto/spare-part-sync.dto.js';
import {
  MAX_CSV_BYTES,
  SparePartsSyncService,
} from './spare-parts-sync.service.js';
import {
  CurrentSyncCaller,
  SparePartSyncTokenAuth,
  type SyncCaller,
} from './sync/sync-token.guard.js';

const CSV_BODY: ApiBodyOptions = {
  schema: {
    type: 'object',
    required: ['file'],
    properties: { file: { type: 'string', format: 'binary' } },
  },
};

/** Import d'un fichier et réglages de la synchronisation des pièces d'un service technique de CHR (F31, R28). */
@ApiTags('pièces détachées')
@ApiBearerAuth()
@Controller('v1/organizations/:id/spare-parts')
export class OrganizationSparePartsSyncController {
  constructor(private readonly sync: SparePartsSyncService) {}

  @Get('integration')
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @ApiOperation({
    summary:
      'Réglages de l’import (lieu de retrait, contact, état par défaut) et jeton de synchronisation (sans sa valeur)',
  })
  @ApiOkResponse({ type: SparePartIntegrationDto })
  integration(
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): Promise<SparePartIntegrationDto> {
    return this.sync.integration(access);
  }

  @Put('integration')
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @ApiOperation({
    summary:
      'Enregistrer le lieu de retrait, le contact et l’état donnés aux pièces créées par un import',
  })
  @ApiOkResponse({ type: SparePartIntegrationDto })
  saveSettings(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @CurrentAuth() auth: AuthContext,
    @Body() body: SparePartImportSettingsDto,
  ): Promise<SparePartIntegrationDto> {
    return this.sync.saveSettings(access, auth.userId, body);
  }

  @Post('integration/token')
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @ApiOperation({
    summary:
      'Créer le jeton de synchronisation (remplace le précédent) : montré une seule fois. 409 import_settings_required',
  })
  @ApiCreatedResponse({ type: SparePartSyncTokenDto })
  createToken(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @CurrentAuth() auth: AuthContext,
  ): Promise<SparePartSyncTokenDto> {
    return this.sync.createToken(access, auth.userId);
  }

  @Delete('integration/token')
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: 'Révoquer le jeton de synchronisation' })
  @ApiNoContentResponse()
  revokeToken(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @CurrentAuth() auth: AuthContext,
  ): Promise<void> {
    return this.sync.revokeToken(access, auth.userId);
  }

  @Post('import')
  @RequireOrganizationPermission(SPARE_PART_MANAGE)
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_CSV_BYTES, files: 1, fields: 0 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody(CSV_BODY)
  @ApiOperation({
    summary:
      'Importer un fichier CSV de pièces (2 000 lignes au plus) ; dry_run=true pour un aperçu. Une pièce déjà ' +
      'présente ne reçoit que sa quantité et son prix ; aucune pièce n’est retirée',
  })
  @ApiOkResponse({ type: SparePartImportReportDto })
  importCsv(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @CurrentAuth() auth: AuthContext,
    @Query() query: ImportSparePartsQueryDto,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<SparePartImportReportDto> {
    return this.sync.importCsv(
      access,
      auth.userId,
      file,
      query.dry_run ?? false,
    );
  }
}

/**
 * Route de synchronisation appelée par le logiciel de stock du CHR ou un outil d'automatisation, avec le jeton créé
 * dans « Mes pièces » (Authorization: Bearer kitchn_sp_…). Elle n'accepte pas la session d'un utilisateur.
 */
@ApiTags('pièces détachées')
@Controller('v1/spare-parts/sync')
export class SparePartsSyncController {
  constructor(private readonly sync: SparePartsSyncService) {}

  @Post()
  @SparePartSyncTokenAuth()
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Envoyer ses pièces (200 au plus par appel, corps de 100 Ko au plus) : création, ou quantité et prix d’une ' +
      'pièce déjà présente. Erreurs rendues pièce par pièce ; 30 appels par minute',
  })
  @ApiOkResponse({ type: SparePartImportReportDto })
  syncParts(
    @CurrentSyncCaller() caller: SyncCaller,
    @Body() body: SyncSparePartsDto,
  ): Promise<SparePartImportReportDto> {
    return this.sync.syncFromApi(caller.access, caller.userId, body);
  }
}
