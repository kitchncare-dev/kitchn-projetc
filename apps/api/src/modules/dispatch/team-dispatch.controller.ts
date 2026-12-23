import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import {
  TEAM_MANAGE,
  type OrganizationAccess,
} from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import {
  AssignmentDto,
  ReassignAssignmentDto,
  TeamAssignmentsDto,
} from './dto/assignment.dto.js';
import { TeamOffersDto } from './dto/offer.dto.js';
import { TeamDispatchService } from './team-dispatch.service.js';

/**
 * Pilotage d'une équipe technicienne (société de réparation, CHR ; R14), réservé à qui la gère (technician.manage) :
 * demandes proposées à ses techniciens, missions en cours, réaffectation avant le départ.
 */
@ApiTags('techniciens : équipe')
@ApiBearerAuth()
@Controller('v1')
export class TeamDispatchController {
  constructor(private readonly team: TeamDispatchService) {}

  @Get('organizations/:id/team-offers')
  @RequireOrganizationPermission(TEAM_MANAGE)
  @ApiOperation({
    summary:
      'Demandes en attente proposées à l’équipe, une par demande, avec les techniciens qui l’ont reçue',
  })
  @ApiOkResponse({ type: TeamOffersDto })
  async offers(
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): Promise<TeamOffersDto> {
    return { items: await this.team.teamOffers(access.organization.id) };
  }

  @Get('organizations/:id/team-assignments')
  @RequireOrganizationPermission(TEAM_MANAGE)
  @ApiOperation({
    summary:
      'Missions en cours des techniciens de l’équipe, avec les collègues vers qui les réaffecter',
  })
  @ApiOkResponse({ type: TeamAssignmentsDto })
  async assignments(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): Promise<TeamAssignmentsDto> {
    return {
      items: await this.team.teamAssignments(
        access.organization.id,
        auth.userId,
      ),
    };
  }

  @Post('assignments/:id/reassign')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(TEAM_MANAGE, 'assignment')
  @ApiOperation({
    summary:
      'Confier la mission à un autre technicien de l’équipe, avant le départ (409 assignment_not_reassignable, technician_not_offered, technician_offline)',
  })
  @ApiOkResponse({ type: AssignmentDto })
  reassign(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: ReassignAssignmentDto,
  ): Promise<AssignmentDto> {
    return this.team.reassign(id, auth.userId, body.technician_profile_id);
  }
}
