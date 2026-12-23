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
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { MAX_FILE_BYTES } from '../files/file-type.js';
import type { UploadedFileData } from '../files/files.service.js';
import { UUID_PARAM } from '../organizations/require-organization-permission.decorator.js';
import { DocumentTypesService } from './document-types.service.js';
import {
  DocumentTypeDto,
  DownloadLinkDto,
  RegisterIndependentTechnicianDto,
  TechnicianDocumentDto,
  TechnicianProfileDto,
  UpdateTechnicianProfileDto,
  UploadTechnicianDocumentDto,
} from './dto/technician.dto.js';
import { toDocumentTypeDto } from './technician.mapper.js';
import { TechniciansService } from './technicians.service.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';

/** Dossier du technicien connecté (F10) : inscription, complétion, justificatifs, soumission. */
@ApiTags('techniciens : mon dossier')
@ApiBearerAuth()
@Controller('v1')
export class MeTechnicianController {
  constructor(
    private readonly technicians: TechniciansService,
    private readonly documentTypes: DocumentTypesService,
  ) {}

  @Get('technician-document-types')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Types de justificatifs demandés aux techniciens' })
  @ApiOkResponse({ type: [DocumentTypeDto] })
  async documentTypeList(): Promise<DocumentTypeDto[]> {
    return (await this.documentTypes.list()).map(toDocumentTypeDto);
  }

  @Post('me/technician-profile')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'S’inscrire comme technicien (indépendant, société de réparation ou CHR ; SIRET obligatoire) : crée son organisation et son dossier en brouillon',
  })
  @ApiCreatedResponse({ type: TechnicianProfileDto })
  register(
    @CurrentAuth() auth: AuthContext,
    @Body() body: RegisterIndependentTechnicianDto,
  ): Promise<TechnicianProfileDto> {
    return this.technicians.register(auth.userId, body);
  }

  @Get('me/technician-profile')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Son dossier technicien : statut, justificatifs, ce qui manque pour le soumettre',
  })
  @ApiOkResponse({ type: TechnicianProfileDto })
  get(@CurrentAuth() auth: AuthContext): Promise<TechnicianProfileDto> {
    return this.technicians.getOwn(auth.userId);
  }

  @Patch('me/technician-profile')
  @AuthenticatedOnly()
  @ApiOperation({
    summary: 'Modifier son dossier (brouillon ou complément demandé)',
  })
  @ApiOkResponse({ type: TechnicianProfileDto })
  update(
    @CurrentAuth() auth: AuthContext,
    @Body() body: UpdateTechnicianProfileDto,
  ): Promise<TechnicianProfileDto> {
    return this.technicians.updateOwn(auth.userId, body);
  }

  @Post('me/technician-profile/documents')
  @Idempotent()
  @AuthenticatedOnly()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 5, fieldSize: 200 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'document_type'],
      properties: {
        file: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG, WebP, HEIC ou PDF, 10 Mo au plus',
        },
        document_type: { type: 'string', example: 'INSURANCE' },
        expires_on: { type: 'string', example: '2027-12-31' },
      },
    },
  })
  @ApiOperation({
    summary:
      'Déposer un justificatif (immatriculation, assurance, qualification…)',
  })
  @ApiCreatedResponse({ type: TechnicianDocumentDto })
  upload(
    @CurrentAuth() auth: AuthContext,
    @Body() body: UploadTechnicianDocumentDto,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<TechnicianDocumentDto> {
    return this.technicians.addDocument(auth.userId, body, file);
  }

  @Get('me/technician-profile/documents/:documentId/download')
  @AuthenticatedOnly()
  @ApiOperation({
    summary: 'Lien temporaire (5 minutes) vers un de ses justificatifs',
  })
  @ApiOkResponse({ type: DownloadLinkDto })
  download(
    @CurrentAuth() auth: AuthContext,
    @Param('documentId', UUID_PARAM) documentId: string,
  ): Promise<DownloadLinkDto> {
    return this.technicians.downloadDocument(auth.userId, documentId);
  }

  @Put('me/technician-profile/photo')
  @AuthenticatedOnly()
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
      properties: { file: { type: 'string', format: 'binary' } },
    },
  })
  @ApiOperation({
    summary:
      'Déposer ou remplacer sa photo de profil (image, montrée aux restaurateurs servis)',
  })
  @ApiOkResponse({ type: TechnicianProfileDto })
  setPhoto(
    @CurrentAuth() auth: AuthContext,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<TechnicianProfileDto> {
    return this.technicians.setPhoto(auth.userId, file);
  }

  @Delete('me/technician-profile/photo')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Retirer sa photo de profil' })
  @ApiOkResponse({ type: TechnicianProfileDto })
  removePhoto(@CurrentAuth() auth: AuthContext): Promise<TechnicianProfileDto> {
    return this.technicians.removePhoto(auth.userId);
  }

  @Get('me/technician-profile/photo')
  @AuthenticatedOnly()
  @ApiOperation({
    summary: 'Lien temporaire (5 minutes) vers sa photo de profil',
  })
  @ApiOkResponse({ type: DownloadLinkDto })
  photo(@CurrentAuth() auth: AuthContext): Promise<DownloadLinkDto> {
    return this.technicians.photoLink(auth.userId);
  }

  @Post('me/technician-profile/documents/:documentId/archive')
  @HttpCode(HttpStatus.OK)
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Retirer un justificatif déposé par erreur (pas un justificatif accepté)',
  })
  @ApiOkResponse({ type: TechnicianDocumentDto })
  archive(
    @CurrentAuth() auth: AuthContext,
    @Param('documentId', UUID_PARAM) documentId: string,
  ): Promise<TechnicianDocumentDto> {
    return this.technicians.archiveDocument(auth.userId, documentId);
  }

  @Post('me/technician-profile/submit')
  @HttpCode(HttpStatus.OK)
  @AuthenticatedOnly()
  @ApiOperation({
    summary: 'Soumettre son dossier à validation (complet, sinon 422 détaillé)',
  })
  @ApiOkResponse({ type: TechnicianProfileDto })
  submit(@CurrentAuth() auth: AuthContext): Promise<TechnicianProfileDto> {
    return this.technicians.submit(auth.userId);
  }
}
