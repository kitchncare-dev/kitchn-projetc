import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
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
  ApiQuery,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { MAX_FILE_BYTES } from '../files/file-type.js';
import type { UploadedFileData } from '../files/files.service.js';
import {
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { EquipmentDocumentsService } from './documents.service.js';
import {
  DOCUMENT_KINDS,
  DownloadLinkDto,
  EquipmentDocumentDto,
  UploadEquipmentDocumentDto,
} from './dto/document.dto.js';
import { EQUIPMENT_MANAGE } from './equipment.service.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';

/** Photos et documents des équipements (F08, ADR 0008). */
@ApiTags('équipements : photos et documents')
@ApiBearerAuth()
@Controller('v1')
export class EquipmentDocumentsController {
  constructor(private readonly documents: EquipmentDocumentsService) {}

  @Get('equipment/:id/documents')
  @RequireOrganizationPermission('equipment.read', 'equipment')
  @ApiOperation({ summary: 'Photos et documents d’un équipement' })
  @ApiQuery({ name: 'include_archived', required: false, type: Boolean })
  @ApiOkResponse({ type: [EquipmentDocumentDto] })
  list(
    @Param('id', UUID_PARAM) id: string,
    @Query('include_archived') includeArchived?: string,
  ): Promise<EquipmentDocumentDto[]> {
    return this.documents.list(id, includeArchived === 'true');
  }

  @Post('equipment/:id/documents')
  @Idempotent()
  @RequireOrganizationPermission(EQUIPMENT_MANAGE, 'equipment')
  // Garde d'accès d'abord, puis lecture du fichier en mémoire, limitée à 10 Mo
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: MAX_FILE_BYTES,
        files: 1,
        fields: 5,
        fieldSize: 2000,
      },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'kind'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG, WebP, HEIC ou PDF, 10 Mo au plus',
        },
        kind: { type: 'string', enum: [...DOCUMENT_KINDS] },
        title: { type: 'string', maxLength: 150 },
      },
    },
  })
  @ApiOperation({
    summary:
      'Ajouter une photo ou un document (type réel vérifié, 10 Mo au plus)',
  })
  @ApiCreatedResponse({ type: EquipmentDocumentDto })
  upload(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: UploadEquipmentDocumentDto,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<EquipmentDocumentDto> {
    return this.documents.add(id, body, file, auth.userId);
  }

  @Get('equipment-documents/:id/download')
  @RequireOrganizationPermission('equipment.read', 'equipment_document')
  @ApiOperation({
    summary:
      'Lien temporaire (5 minutes) pour afficher ou télécharger le fichier',
  })
  @ApiOkResponse({ type: DownloadLinkDto })
  download(@Param('id', UUID_PARAM) id: string): Promise<DownloadLinkDto> {
    return this.documents.downloadLink(id);
  }

  @Post('equipment-documents/:id/archive')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(EQUIPMENT_MANAGE, 'equipment_document')
  @ApiOperation({ summary: 'Archiver un document (le fichier est conservé)' })
  @ApiOkResponse({ type: EquipmentDocumentDto })
  archive(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<EquipmentDocumentDto> {
    return this.documents.archive(id, auth.userId);
  }
}
