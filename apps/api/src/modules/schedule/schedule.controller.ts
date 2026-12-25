import { Controller, Get } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
} from '../organizations/require-organization-permission.decorator.js';
import { OngoingInterventionsDto, ScheduleDto } from './dto/schedule.dto.js';
import { ScheduleService } from './schedule.service.js';

const REQUEST_READ = 'request.read';

/** Planning : rendez-vous à venir (demandes planifiées et réparations au créneau choisi). */
@ApiTags('planning')
@ApiBearerAuth()
@Controller('v1')
export class ScheduleController {
  constructor(private readonly schedule: ScheduleService) {}

  @Get('organizations/:id/schedule')
  @RequireOrganizationPermission(REQUEST_READ)
  @ApiOperation({
    summary:
      'Rendez-vous à venir des établissements accessibles : demandes planifiées et réparations au créneau choisi',
  })
  @ApiOkResponse({ type: ScheduleDto })
  customer(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): Promise<ScheduleDto> {
    return this.schedule.forCustomer(access, auth.userId);
  }

  @Get('organizations/:id/ongoing-interventions')
  @RequireOrganizationPermission(REQUEST_READ)
  @ApiOperation({
    summary:
      'Interventions en cours des établissements accessibles : du technicien trouvé à la réparation, sans les rendez-vous à venir (planning)',
  })
  @ApiOkResponse({ type: OngoingInterventionsDto })
  ongoing(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
  ): Promise<OngoingInterventionsDto> {
    return this.schedule.ongoingForCustomer(access, auth.userId);
  }

  @Get('me/schedule')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Rendez-vous à venir du technicien : interventions planifiées et réparations au créneau choisi',
  })
  @ApiOkResponse({ type: ScheduleDto })
  technician(@CurrentAuth() auth: AuthContext): Promise<ScheduleDto> {
    return this.schedule.forTechnician(auth.userId);
  }
}
