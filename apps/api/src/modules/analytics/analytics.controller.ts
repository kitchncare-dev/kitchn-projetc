import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermission } from '../../core/auth/permissions.decorator.js';
import {
  PlatformKpisDto,
  PlatformKpisQueryDto,
} from './dto/platform-kpis.dto.js';
import { AnalyticsService } from './analytics.service.js';

export const ANALYTICS_READ = 'admin:analytics.read';

/** Indicateurs de pilotage de la plateforme (F29), pour la console d'administration. */
@ApiTags('admin')
@ApiBearerAuth()
@Controller('v1/admin/kpis')
export class AnalyticsController {
  constructor(private readonly analytics: AnalyticsService) {}

  @Get()
  @RequirePermission(ANALYTICS_READ)
  @ApiOperation({
    summary:
      'Indicateurs du mois (activité, délais médians, montants engagés, qualité), le mois précédent pour comparer, et l’état actuel du réseau',
  })
  @ApiOkResponse({ type: PlatformKpisDto })
  platform(@Query() query: PlatformKpisQueryDto): Promise<PlatformKpisDto> {
    return this.analytics.platform(query.month);
  }
}
