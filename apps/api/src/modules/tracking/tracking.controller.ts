import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { REQUEST_READ } from '../requests/service-request.mapper.js';
import { TrackingDto } from './dto/tracking.dto.js';
import { TrackingService } from './tracking.service.js';

@ApiTags('demandes d’intervention')
@ApiBearerAuth()
@Controller('v1/service-requests/:id/tracking')
export class TrackingController {
  constructor(private readonly tracking: TrackingService) {}

  @Get()
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary:
      'État court d’une demande, à relire périodiquement : empreinte, messages non lus, rythme conseillé',
  })
  @ApiOkResponse({ type: TrackingDto })
  get(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<TrackingDto> {
    return this.tracking.forRequest(access, id, auth.userId);
  }
}
