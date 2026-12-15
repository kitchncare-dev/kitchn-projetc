import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { MissionMapDto, MissionMapQueryDto } from './dto/mission-map.dto.js';
import { MissionMapService } from './mission-map.service.js';

/** Mini-carte des missions autour du technicien (F14). */
@ApiTags('techniciens : propositions')
@ApiBearerAuth()
@Controller('v1')
export class MissionMapController {
  constructor(private readonly map: MissionMapService) {}

  @Get('me/mission-map')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Propositions en attente et missions en cours à leur position, autour de sa position ou de sa zone',
  })
  @ApiOkResponse({ type: MissionMapDto })
  get(
    @CurrentAuth() auth: AuthContext,
    @Query() query: MissionMapQueryDto,
  ): Promise<MissionMapDto> {
    return this.map.forTechnician(auth.userId, query);
  }
}
