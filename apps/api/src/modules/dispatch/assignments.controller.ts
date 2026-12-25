import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { MediaDownloadQueryDto } from '../files/dto/video.dto.js';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { Announces } from '../../core/events/announces.decorator.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import {
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { RequestDownloadLinkDto } from '../requests/dto/service-request.dto.js';
import {
  ASSIGNMENT_UPDATE,
  AssignmentsService,
} from './assignments.service.js';
import {
  AssignmentDto,
  AssignmentListDto,
  PositionDto,
  TravelUpdateDto,
} from './dto/assignment.dto.js';
import { StartCodeInputDto } from './dto/start-code.dto.js';
import {
  MissionHistoryItemDto,
  PaginatedMissionHistoryDto,
} from './dto/mission-history.dto.js';
import {
  PaginationQueryDto,
  toPage,
} from '../../core/pagination/pagination.js';

export const ASSIGNMENT_READ = 'assignment.read';

/** Demandes affectées au technicien (F14, suite) : détail complet, départ, arrivée sur place (R05). */
@ApiTags('techniciens : affectations')
@ApiBearerAuth()
@Controller('v1')
export class AssignmentsController {
  constructor(private readonly assignments: AssignmentsService) {}

  @Get('me/assignments')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Ses affectations en cours' })
  @ApiOkResponse({ type: AssignmentListDto })
  list(@CurrentAuth() auth: AuthContext): Promise<AssignmentListDto> {
    return this.assignments.listMine(auth.userId);
  }

  @Get('me/interventions')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Historique : ses missions terminées (résumé de la demande, sans contact ni consignes)',
  })
  @ApiOkResponse({ type: PaginatedMissionHistoryDto })
  history(
    @CurrentAuth() auth: AuthContext,
    @Query() query: PaginationQueryDto,
  ): Promise<PaginatedMissionHistoryDto> {
    return this.assignments.history(auth.userId, toPage(query));
  }

  @Get('me/interventions/:id')
  @AuthenticatedOnly()
  @ApiOperation({
    summary: 'Une de ses missions terminées (id de l’affectation)',
  })
  @ApiOkResponse({ type: MissionHistoryItemDto })
  historyItem(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<MissionHistoryItemDto> {
    return this.assignments.historyItem(id, auth.userId);
  }

  @Get('assignments/:id')
  @RequireOrganizationPermission(ASSIGNMENT_READ, 'assignment')
  @ApiOperation({
    summary:
      'Détail : demande complète (adresse, contact, équipement, pièces jointes), départ, arrivée',
  })
  @ApiOkResponse({ type: AssignmentDto })
  get(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<AssignmentDto> {
    return this.assignments.get(id, auth.userId);
  }

  @Get('assignments/:id/attachments/:attachmentId/download')
  @RequireOrganizationPermission(ASSIGNMENT_READ, 'assignment')
  @ApiOperation({
    summary: 'Lien temporaire (5 minutes) vers une pièce jointe de la demande',
  })
  @ApiOkResponse({ type: RequestDownloadLinkDto })
  download(
    @Param('id', UUID_PARAM) id: string,
    @Param('attachmentId', UUID_PARAM) attachmentId: string,
    @Query() query: MediaDownloadQueryDto,
  ): Promise<RequestDownloadLinkDto> {
    return this.assignments.attachmentLink(id, attachmentId, query.variant);
  }

  @Get('assignments/:id/access-photo')
  @RequireOrganizationPermission(ASSIGNMENT_READ, 'assignment')
  @ApiOperation({
    summary:
      'Lien temporaire (5 minutes) vers la photo d’accès jointe par le restaurateur',
  })
  @ApiOkResponse({ type: RequestDownloadLinkDto })
  accessPhoto(
    @Param('id', UUID_PARAM) id: string,
  ): Promise<RequestDownloadLinkDto> {
    return this.assignments.accessPhotoLink(id);
  }

  @Post('assignments/:id/start-travel')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(ASSIGNMENT_UPDATE, 'assignment')
  @ApiOperation({
    summary:
      'Indiquer son départ vers l’établissement (restaurateur prévenu) ; R24 : arrivée prévue = trajet estimé + marge',
  })
  @ApiOkResponse({ type: AssignmentDto })
  startTravel(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: TravelUpdateDto,
  ): Promise<AssignmentDto> {
    return this.assignments.startTravel(id, auth.userId, body?.position);
  }

  @Post('assignments/:id/confirm-on-the-way')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(ASSIGNMENT_UPDATE, 'assignment')
  @ApiOperation({
    summary:
      'Répondre « toujours en route » après l’heure d’arrivée prévue (R24) : nouvelle arrivée prévue, restaurateur prévenu',
  })
  @ApiOkResponse({ type: AssignmentDto })
  confirmOnTheWay(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: TravelUpdateDto,
  ): Promise<AssignmentDto> {
    return this.assignments.confirmOnTheWay(id, auth.userId, body?.position);
  }

  @Post('assignments/:id/withdraw')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationPermission(ASSIGNMENT_UPDATE, 'assignment')
  @ApiOperation({
    summary:
      'Se désister avant d’arriver (R24) : la demande est relancée aussitôt auprès de tous les techniciens, sans frais pour le restaurateur',
  })
  @ApiNoContentResponse()
  async withdraw(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<void> {
    await this.assignments.withdraw(id, auth.userId);
  }

  @Post('assignments/:id/positions')
  @Announces('nothing')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(ASSIGNMENT_UPDATE, 'assignment')
  @ApiOperation({
    summary:
      'Envoyer sa position : l’arrivée (ou, pour une intervention planifiée, le droit de démarrer sans code) est acquise après 10 min à 200 m au plus de l’établissement (R05)',
  })
  @ApiOkResponse({ type: AssignmentDto })
  position(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() input: PositionDto,
  ): Promise<AssignmentDto> {
    return this.assignments.recordPosition(id, auth.userId, input);
  }

  @Post('assignments/:id/arrival-code')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(ASSIGNMENT_UPDATE, 'assignment')
  @ApiOperation({
    summary:
      'Valider son arrivée avec le code à 4 chiffres du restaurateur, sans attendre les 10 minutes de présence',
    description:
      'Erreurs : start_code_invalid (422, erreur comptée), start_code_locked (409, 5 erreurs : nouveau code à demander), already_arrived (409).',
  })
  @ApiOkResponse({ type: AssignmentDto })
  arriveWithCode(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() input: StartCodeInputDto,
  ): Promise<AssignmentDto> {
    return this.assignments.arriveWithCode(id, auth.userId, input.code);
  }
}
