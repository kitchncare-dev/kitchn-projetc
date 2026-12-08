import { Controller, Get, Param } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import {
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { RequestDownloadLinkDto } from '../requests/dto/service-request.dto.js';
import { InterventionDto } from './dto/intervention.dto.js';
import {
  INTERVENTION_READ,
  InterventionsService,
} from './interventions.service.js';

/** Intervention vue par le restaurateur (F16) : compte rendu, pièces remplacées, photos. */
@ApiTags('demandes d’intervention')
@ApiBearerAuth()
@Controller('v1/service-requests/:id/intervention')
export class InterventionsController {
  constructor(private readonly interventions: InterventionsService) {}

  @Get()
  @RequireOrganizationPermission(INTERVENTION_READ, 'service_request')
  @ApiOperation({
    summary: 'Intervention de la demande : compte rendu, pièces, photos',
  })
  @ApiOkResponse({ type: InterventionDto })
  get(@Param('id', UUID_PARAM) id: string): Promise<InterventionDto> {
    return this.interventions.forRequest(id);
  }

  @Get('photos/:photoId/download')
  @RequireOrganizationPermission(INTERVENTION_READ, 'service_request')
  @ApiOperation({ summary: 'Lien temporaire (5 minutes) vers une photo' })
  @ApiOkResponse({ type: RequestDownloadLinkDto })
  photo(
    @Param('id', UUID_PARAM) id: string,
    @Param('photoId', UUID_PARAM) photoId: string,
  ): Promise<RequestDownloadLinkDto> {
    return this.interventions.photoLink({ serviceRequestId: id }, photoId);
  }
}
