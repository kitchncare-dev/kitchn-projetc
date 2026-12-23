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
} from '@nestjs/swagger';
import {
  MediaDownloadQueryDto,
  PrepareVideoDto,
  VideoUploadDto,
} from '../files/dto/video.dto.js';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { toPage } from '../../core/pagination/pagination.js';
import { MAX_FILE_BYTES } from '../files/file-type.js';
import type { UploadedFileData } from '../files/files.service.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import {
  TravelFeeEstimateQueryDto,
  TravelFeeQuoteDto,
} from '../pricing/dto/travel-fee.dto.js';
import {
  CancelServiceRequestDto,
  CreateServiceRequestDto,
  PaginatedServiceRequestsDto,
  RequestDownloadLinkDto,
  ServiceRequestAttachmentDto,
  ServiceRequestDto,
  ServiceRequestQueryDto,
  StatusHistoryEntryDto,
  UpdateServiceRequestDto,
} from './dto/service-request.dto.js';
import {
  REQUEST_CANCEL,
  REQUEST_CREATE,
  REQUEST_READ,
} from './service-request.mapper.js';
import { ServiceRequestsService } from './service-requests.service.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';

/**
 * Demandes d'intervention (F13 A). Les trois rôles clients créent, suivent et annulent les demandes des
 * établissements auxquels ils ont accès (request.create, request.read, request.cancel).
 */
@ApiTags('demandes d’intervention')
@ApiBearerAuth()
@Controller('v1')
export class ServiceRequestsController {
  constructor(private readonly requests: ServiceRequestsService) {}

  @Post('establishments/:id/service-requests')
  @Idempotent()
  @RequireOrganizationPermission(REQUEST_CREATE, 'establishment')
  @ApiOperation({
    summary:
      'Créer une demande en brouillon (un équipement de l’établissement, urgence, description)',
  })
  @ApiCreatedResponse({ type: ServiceRequestDto })
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) establishmentId: string,
    @Body() body: CreateServiceRequestDto,
  ): Promise<ServiceRequestDto> {
    return this.requests.create(access, establishmentId, body, auth.userId);
  }

  @Get('establishments/:id/travel-fee-estimate')
  @RequireOrganizationPermission(REQUEST_CREATE, 'establishment')
  @ApiOperation({
    summary:
      'Estimer les frais de déplacement (zone de l’établissement x urgence) avant de créer la demande',
  })
  @ApiOkResponse({ type: TravelFeeQuoteDto })
  estimate(
    @Param('id', UUID_PARAM) establishmentId: string,
    @Query() query: TravelFeeEstimateQueryDto,
  ): Promise<TravelFeeQuoteDto> {
    return this.requests.estimate(establishmentId, query.urgency);
  }

  @Get('organizations/:id/service-requests')
  @RequireOrganizationPermission(REQUEST_READ)
  @ApiOperation({
    summary:
      'Lister les demandes des établissements accessibles (statut, urgence, établissement, équipement, dates)',
  })
  @ApiOkResponse({ type: PaginatedServiceRequestsDto })
  list(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Query() query: ServiceRequestQueryDto,
  ): Promise<PaginatedServiceRequestsDto> {
    return this.requests.list(access, auth.userId, query, toPage(query));
  }

  @Get('service-requests/:id')
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({ summary: 'Détail d’une demande (allowed_actions)' })
  @ApiOkResponse({ type: ServiceRequestDto })
  get(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<ServiceRequestDto> {
    return this.requests.get(access, id);
  }

  @Patch('service-requests/:id')
  @RequireOrganizationPermission(REQUEST_CREATE, 'service_request')
  @ApiOperation({ summary: 'Modifier un brouillon' })
  @ApiOkResponse({ type: ServiceRequestDto })
  update(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: UpdateServiceRequestDto,
  ): Promise<ServiceRequestDto> {
    return this.requests.update(access, id, body);
  }

  @Post('service-requests/:id/attachments')
  @Idempotent()
  @RequireOrganizationPermission(REQUEST_CREATE, 'service_request')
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
          description: 'JPEG, PNG, WebP, HEIC ou PDF, 10 Mo au plus',
        },
      },
    },
  })
  @ApiOperation({
    summary:
      'Joindre une photo ou un document à un brouillon (type réel vérifié, 10 Mo, 10 pièces au plus)',
  })
  @ApiCreatedResponse({ type: ServiceRequestAttachmentDto })
  addAttachment(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @UploadedFile() file: UploadedFileData | undefined,
  ): Promise<ServiceRequestAttachmentDto> {
    return this.requests.addAttachment(id, file, auth.userId);
  }

  @Get('service-requests/:id/attachments/:attachmentId/download')
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary: 'Lien temporaire (5 minutes) vers une pièce jointe',
  })
  @ApiOkResponse({ type: RequestDownloadLinkDto })
  download(
    @Param('id', UUID_PARAM) id: string,
    @Param('attachmentId', UUID_PARAM) attachmentId: string,
    @Query() query: MediaDownloadQueryDto,
  ): Promise<RequestDownloadLinkDto> {
    return this.requests.attachmentLink(id, attachmentId, {
      side: 'customer',
      variant: query.variant,
    });
  }

  @Post('service-requests/:id/videos')
  @Idempotent()
  @RequireOrganizationPermission(REQUEST_CREATE, 'service_request')
  @ApiOperation({
    summary:
      'Préparer une vidéo jointe à un brouillon (45 s, 500 Mo, 3 au plus) : session de dépôt direct (ADR 0026)',
  })
  @ApiCreatedResponse({ type: VideoUploadDto })
  prepareVideo(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: PrepareVideoDto,
  ): Promise<VideoUploadDto> {
    return this.requests.prepareVideo(id, auth.userId, body);
  }

  @Post('service-requests/:id/videos/:fileId/complete')
  @Idempotent()
  @RequireOrganizationPermission(REQUEST_CREATE, 'service_request')
  @ApiOperation({
    summary:
      'Fin d’envoi d’une vidéo : pièce jointe créée, vidéo convertie en quelques minutes (statut PENDING puis READY)',
  })
  @ApiCreatedResponse({ type: ServiceRequestAttachmentDto })
  completeVideo(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Param('fileId', UUID_PARAM) fileId: string,
  ): Promise<ServiceRequestAttachmentDto> {
    return this.requests.completeVideo(id, fileId, auth.userId);
  }

  @Post('service-requests/:id/attachments/:attachmentId/remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationPermission(REQUEST_CREATE, 'service_request')
  @ApiOperation({
    summary:
      'Retirer une pièce jointe d’un brouillon (le fichier est conservé)',
  })
  @ApiNoContentResponse()
  removeAttachment(
    @Param('id', UUID_PARAM) id: string,
    @Param('attachmentId', UUID_PARAM) attachmentId: string,
  ): Promise<void> {
    return this.requests.removeAttachment(id, attachmentId);
  }

  @Post('service-requests/:id/submit')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(REQUEST_CREATE, 'service_request')
  @ApiOperation({
    summary:
      'Envoyer la demande : elle est figée (copies de l’équipement et de l’établissement)',
  })
  @ApiOkResponse({ type: ServiceRequestDto })
  submit(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<ServiceRequestDto> {
    return this.requests.submit(access, id, auth.userId);
  }

  @Post('service-requests/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(REQUEST_CANCEL, 'service_request')
  @ApiOperation({
    summary:
      'Annuler une demande (brouillon ou envoyée, tant qu’aucun technicien n’est engagé)',
  })
  @ApiOkResponse({ type: ServiceRequestDto })
  cancel(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: CancelServiceRequestDto,
  ): Promise<ServiceRequestDto> {
    return this.requests.cancel(access, id, body, auth.userId);
  }

  @Post('service-requests/:id/relaunch')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(REQUEST_CREATE, 'service_request')
  @ApiOperation({
    summary:
      'Relancer une demande sans technicien : nouvelle recherche depuis la zone A, frais recalculés au barème du moment',
  })
  @ApiOkResponse({ type: ServiceRequestDto })
  relaunch(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<ServiceRequestDto> {
    return this.requests.relaunch(access, id, auth.userId);
  }

  @Delete('service-requests/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationPermission(REQUEST_CANCEL, 'service_request')
  @ApiOperation({
    summary:
      'Supprimer un brouillon ou une demande sans technicien : annulée et retirée des listes (historique conservé)',
  })
  @ApiNoContentResponse()
  remove(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<void> {
    return this.requests.remove(id, auth.userId);
  }

  @Post('service-requests/:id/price-increase/accept')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(REQUEST_CREATE, 'service_request')
  @ApiOperation({
    summary:
      'Accepter la relance plus chère : nouveaux frais, recherche relancée en zone A',
  })
  @ApiOkResponse({ type: ServiceRequestDto })
  acceptPriceIncrease(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<ServiceRequestDto> {
    return this.requests.acceptPriceIncrease(access, id, auth.userId);
  }

  @Post('service-requests/:id/price-increase/decline')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(REQUEST_CREATE, 'service_request')
  @ApiOperation({ summary: 'Refuser la relance plus chère' })
  @ApiOkResponse({ type: ServiceRequestDto })
  declinePriceIncrease(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<ServiceRequestDto> {
    return this.requests.declinePriceIncrease(access, id);
  }

  @Get('service-requests/:id/status-history')
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary: 'Historique des statuts (du plus ancien au plus récent)',
  })
  @ApiOkResponse({ type: [StatusHistoryEntryDto] })
  statusHistory(
    @Param('id', UUID_PARAM) id: string,
  ): Promise<StatusHistoryEntryDto[]> {
    return this.requests.statusHistory(id);
  }
}
