import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { Announces } from '../../core/events/announces.decorator.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';
import { ASSIGNMENT_READ } from '../dispatch/assignments.controller.js';
import { MAX_FILE_BYTES } from '../files/file-type.js';
import type { UploadedFileData } from '../files/files.service.js';
import {
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { RequestDownloadLinkDto } from '../requests/dto/service-request.dto.js';
import {
  AddInterventionPhotoDto,
  ClosureDto,
  InterventionDto,
  SaveInterventionReportDto,
  StartInterventionDto,
} from './dto/intervention.dto.js';
import {
  INTERVENTION_UPDATE,
  InterventionsService,
} from './interventions.service.js';

/** Intervention du technicien affecté (F16) : démarrage, compte rendu, photos, fin ; clôture avec le seul rapport. */
@ApiTags('techniciens : intervention et clôture')
@ApiBearerAuth()
@Controller('v1/assignments/:id')
export class TechnicianInterventionsController {
  constructor(private readonly interventions: InterventionsService) {}

  @Get('intervention')
  @RequireOrganizationPermission(ASSIGNMENT_READ, 'assignment')
  @ApiOperation({ summary: 'Intervention : compte rendu, pièces, photos' })
  @ApiOkResponse({ type: InterventionDto })
  get(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<InterventionDto> {
    return this.interventions.forAssignment(id, auth.userId);
  }

  @Post('intervention')
  @RequireOrganizationPermission(INTERVENTION_UPDATE, 'assignment')
  @ApiOperation({
    summary:
      'Démarrer l’intervention : devis accepté (immédiat) ou planifié (code à 6 chiffres du restaurateur)',
  })
  @ApiCreatedResponse({ type: InterventionDto })
  start(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: StartInterventionDto,
  ): Promise<InterventionDto> {
    return this.interventions.start(id, auth.userId, body.start_code);
  }

  @Put('intervention/report')
  @Announces('nothing')
  @RequireOrganizationPermission(INTERVENTION_UPDATE, 'assignment')
  @ApiOperation({
    summary:
      'Compte rendu : travaux faits, remise en service, remarque, pièces remplacées (jusqu’à la fin)',
  })
  @ApiOkResponse({ type: InterventionDto })
  saveReport(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: SaveInterventionReportDto,
  ): Promise<InterventionDto> {
    return this.interventions.saveReport(id, auth.userId, body);
  }

  @Post('intervention/photos')
  @Announces('nothing')
  @Idempotent()
  @RequireOrganizationPermission(INTERVENTION_UPDATE, 'assignment')
  // Garde d'accès d'abord, puis lecture du fichier en mémoire, limitée à 10 Mo
  @UseInterceptors(
    FileInterceptor('file', {
      limits: { fileSize: MAX_FILE_BYTES, files: 1, fields: 1 },
    }),
  )
  @ApiConsumes('multipart/form-data')
  @ApiBody({
    schema: {
      type: 'object',
      required: ['file', 'kind'],
      properties: {
        kind: { type: 'string', enum: ['BEFORE', 'AFTER'] },
        file: {
          type: 'string',
          format: 'binary',
          description: 'JPEG, PNG, WebP ou HEIC, 10 Mo au plus',
        },
      },
    },
  })
  @ApiOperation({
    summary: 'Ajouter une photo avant / après (20 au plus)',
  })
  @ApiCreatedResponse({ type: InterventionDto })
  addPhoto(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: AddInterventionPhotoDto,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<InterventionDto> {
    return this.interventions.addPhoto(id, auth.userId, body.kind, file);
  }

  @Post('intervention/photos/:photoId/remove')
  @Announces('nothing')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(INTERVENTION_UPDATE, 'assignment')
  @ApiOperation({
    summary: 'Retirer une photo avant la fin (le fichier est conservé)',
  })
  @ApiOkResponse({ type: InterventionDto })
  removePhoto(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Param('photoId', UUID_PARAM) photoId: string,
  ): Promise<InterventionDto> {
    return this.interventions.removePhoto(id, auth.userId, photoId);
  }

  @Get('intervention/photos/:photoId/download')
  @RequireOrganizationPermission(ASSIGNMENT_READ, 'assignment')
  @ApiOperation({ summary: 'Lien temporaire (5 minutes) vers une photo' })
  @ApiOkResponse({ type: RequestDownloadLinkDto })
  photo(
    @Param('id', UUID_PARAM) id: string,
    @Param('photoId', UUID_PARAM) photoId: string,
  ): Promise<RequestDownloadLinkDto> {
    return this.interventions.photoLink({ assignmentId: id }, photoId);
  }

  @Post('intervention/complete')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(INTERVENTION_UPDATE, 'assignment')
  @ApiOperation({
    summary:
      'Déclarer la fin : demande clôturée (sans validation du restaurateur), entrée vérifiée dans l’historique',
  })
  @ApiOkResponse({ type: InterventionDto })
  complete(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<InterventionDto> {
    return this.interventions.complete(id, auth.userId);
  }

  @Post('close')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(INTERVENTION_UPDATE, 'assignment')
  @ApiOperation({
    summary:
      'Clôturer avec le seul rapport de diagnostic : sans devis, ou devis refusé ou expiré',
  })
  @ApiOkResponse({ type: ClosureDto })
  close(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<ClosureDto> {
    return this.interventions.closeWithReport(id, auth.userId);
  }
}
