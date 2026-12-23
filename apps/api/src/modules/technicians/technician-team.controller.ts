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
  ApiCreatedResponse,
  ApiNoContentResponse,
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
  CreateTeamTechnicianDto,
  TeamTechnicianCredentialsDto,
  TeamTechniciansDto,
} from './dto/team.dto.js';
import { TechnicianTeamService } from './technician-team.service.js';

/**
 * Équipe d'une société de réparation ou d'un CHR (R14) : ses techniciens, chacun avec son compte. Réservé à qui gère
 * l'équipe (technician.manage, propriétaire). Pas d'Idempotency-Key : la réponse porte un mot de passe provisoire,
 * qui ne doit être enregistré nulle part.
 */
@ApiTags('techniciens : équipe')
@ApiBearerAuth()
@Controller('v1/organizations/:id/technicians')
export class TechnicianTeamController {
  constructor(private readonly team: TechnicianTeamService) {}

  @Get()
  @RequireOrganizationPermission(TEAM_MANAGE)
  @ApiOperation({
    summary:
      'Techniciens de l’équipe (le propriétaire d’abord) : en ligne, missions en cours, mot de passe provisoire',
  })
  @ApiOkResponse({ type: TeamTechniciansDto })
  async list(
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): Promise<TeamTechniciansDto> {
    return { items: await this.team.list(access) };
  }

  @Post()
  @RequireOrganizationPermission(TEAM_MANAGE)
  @ApiOperation({
    summary:
      'Ajouter un technicien : crée son compte avec un mot de passe provisoire, montré une seule fois (409 email_taken)',
  })
  @ApiCreatedResponse({ type: TeamTechnicianCredentialsDto })
  create(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Body() body: CreateTeamTechnicianDto,
  ): Promise<TeamTechnicianCredentialsDto> {
    return this.team.create(access, auth.userId, body);
  }

  @Post(':profileId/temporary-password')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(TEAM_MANAGE)
  @ApiOperation({
    summary:
      'Nouveau mot de passe provisoire, tant que le technicien n’a pas choisi le sien (409 password_already_chosen)',
  })
  @ApiOkResponse({ type: TeamTechnicianCredentialsDto })
  resetPassword(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('profileId', UUID_PARAM) profileId: string,
  ): Promise<TeamTechnicianCredentialsDto> {
    return this.team.resetPassword(access, auth.userId, profileId);
  }

  @Post(':profileId/remove')
  @HttpCode(HttpStatus.NO_CONTENT)
  @RequireOrganizationPermission(TEAM_MANAGE)
  @ApiOperation({
    summary:
      'Retirer un technicien de l’équipe (409 technician_has_active_mission tant qu’une mission est en cours)',
  })
  @ApiNoContentResponse()
  async remove(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('profileId', UUID_PARAM) profileId: string,
  ): Promise<void> {
    await this.team.remove(access, auth.userId, profileId);
  }
}
