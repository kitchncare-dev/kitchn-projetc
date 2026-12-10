import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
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
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { UUID_PARAM } from '../organizations/require-organization-permission.decorator.js';
import {
  CreateTimeOffDto,
  OnlineStatusDto,
  SetOnlineStatusDto,
  ReplaceSkillsDto,
  SetAvailabilityDto,
  SetServiceAreaDto,
  TechnicianCoverageDto,
  TimeOffDto,
  TimeOffQueryDto,
} from './dto/coverage.dto.js';
import { TechnicianCoverageService } from './technician-coverage.service.js';

/** Compétences, zone et disponibilités du technicien connecté (F11). */
@ApiTags('techniciens : compétences, zone, disponibilités')
@ApiBearerAuth()
@Controller('v1/me/technician-profile')
export class MeTechnicianCoverageController {
  constructor(private readonly coverage: TechnicianCoverageService) {}

  @Get('coverage')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Ses compétences, sa zone, sa disponibilité et ce qui manque pour recevoir des demandes',
  })
  @ApiOkResponse({ type: TechnicianCoverageDto })
  get(@CurrentAuth() auth: AuthContext): Promise<TechnicianCoverageDto> {
    return this.coverage.getOwn(auth.userId);
  }

  @Put('skills')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Remplacer ses compétences : catégories (Chaud, Froid ou plus précises) et types d’équipement du catalogue',
  })
  @ApiOkResponse({ type: TechnicianCoverageDto })
  replaceSkills(
    @CurrentAuth() auth: AuthContext,
    @Body() body: ReplaceSkillsDto,
  ): Promise<TechnicianCoverageDto> {
    return this.coverage.replaceSkills(auth.userId, body);
  }

  @Put('service-area')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Définir sa zone : adresse de départ (géocodée), rayon en km, départements couverts en entier (métropole)',
  })
  @ApiOkResponse({ type: TechnicianCoverageDto })
  setServiceArea(
    @CurrentAuth() auth: AuthContext,
    @Body() body: SetServiceAreaDto,
  ): Promise<TechnicianCoverageDto> {
    return this.coverage.setServiceArea(auth.userId, body);
  }

  @Put('availability')
  @AuthenticatedOnly()
  @ApiOperation({
    summary: 'Se déclarer disponible ou non, et définir ses horaires habituels',
  })
  @ApiOkResponse({ type: TechnicianCoverageDto })
  setAvailability(
    @CurrentAuth() auth: AuthContext,
    @Body() body: SetAvailabilityDto,
  ): Promise<TechnicianCoverageDto> {
    return this.coverage.setAvailability(auth.userId, body);
  }

  @Put('online-status')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Se mettre en ligne ou hors ligne (F14) : en ligne d’office pendant ses horaires ; hors horaires, en ligne pour 30 min (prolongées par son activité) ; hors ligne pendant ses horaires = pause jusqu’à la fin de la plage. Hors ligne, les propositions restent visibles, sans notification, et ne peuvent pas être acceptées',
  })
  @ApiOkResponse({ type: OnlineStatusDto })
  setOnline(
    @CurrentAuth() auth: AuthContext,
    @Body() body: SetOnlineStatusDto,
  ): Promise<OnlineStatusDto> {
    return this.coverage.setOnline(auth.userId, body.online);
  }

  @Post('presence')
  @HttpCode(200)
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Activité dans l’application (F14) : prolonge de 30 min un passage en ligne hors horaires encore valable',
  })
  @ApiOkResponse({ type: OnlineStatusDto })
  heartbeat(@CurrentAuth() auth: AuthContext): Promise<OnlineStatusDto> {
    return this.coverage.heartbeat(auth.userId);
  }

  @Get('online-status')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Son statut en ligne / hors ligne' })
  @ApiOkResponse({ type: OnlineStatusDto })
  getOnline(@CurrentAuth() auth: AuthContext): Promise<OnlineStatusDto> {
    return this.coverage.getOnline(auth.userId);
  }

  @Get('time-off')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Ses absences (en cours et à venir par défaut)' })
  @ApiOkResponse({ type: [TimeOffDto] })
  listTimeOff(
    @CurrentAuth() auth: AuthContext,
    @Query() query: TimeOffQueryDto,
  ): Promise<TimeOffDto[]> {
    return this.coverage.listTimeOff(auth.userId, query.include_past ?? false);
  }

  @Post('time-off')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Déclarer une absence (congés, indisponibilité)' })
  @ApiCreatedResponse({ type: TimeOffDto })
  addTimeOff(
    @CurrentAuth() auth: AuthContext,
    @Body() body: CreateTimeOffDto,
  ): Promise<TimeOffDto> {
    return this.coverage.addTimeOff(auth.userId, body);
  }

  @Post('time-off/:timeOffId/cancel')
  @HttpCode(HttpStatus.OK)
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Annuler une absence en cours ou à venir' })
  @ApiOkResponse({ type: TimeOffDto })
  cancelTimeOff(
    @CurrentAuth() auth: AuthContext,
    @Param('timeOffId', UUID_PARAM) timeOffId: string,
  ): Promise<TimeOffDto> {
    return this.coverage.cancelTimeOff(auth.userId, timeOffId);
  }
}
