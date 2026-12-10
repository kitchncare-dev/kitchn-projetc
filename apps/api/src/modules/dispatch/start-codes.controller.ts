import {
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
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { REQUEST_READ } from '../requests/service-request.mapper.js';
import { StartCodeViewDto } from './dto/start-code.dto.js';
import { StartCodesService } from './start-codes.service.js';

/**
 * Code de démarrage d'une demande vu par le restaurateur : toute l'équipe qui voit la demande le lit et peut en
 * créer un nouveau. Il valide l'arrivée du technicien, ou le démarrage d'une intervention planifiée.
 */
@ApiTags('demandes d’intervention')
@ApiBearerAuth()
@Controller('v1/service-requests/:id/start-code')
export class StartCodesController {
  constructor(private readonly startCodes: StartCodesService) {}

  @Get()
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary:
      'Code à 4 chiffres à donner au technicien (null quand il ne sert plus)',
  })
  @ApiOkResponse({ type: StartCodeViewDto })
  get(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<StartCodeViewDto> {
    return this.startCodes.forRequest(access, id);
  }

  @Post('renew')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({
    summary:
      'Créer un nouveau code (le précédent ne marche plus, erreurs remises à zéro)',
    description:
      'Erreur : start_code_not_needed (409) quand le technicien est déjà sur place sans intervention planifiée.',
  })
  @ApiOkResponse({ type: StartCodeViewDto })
  renew(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<StartCodeViewDto> {
    return this.startCodes.renew(access, id);
  }
}
