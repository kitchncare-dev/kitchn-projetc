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
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { toPage } from '../../core/pagination/pagination.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import {
  DeclareHistoryEntryDto,
  HistoryEntryDto,
  HistoryQueryDto,
  PaginatedHistoryDto,
  WithdrawHistoryEntryDto,
} from './dto/history.dto.js';
import { EQUIPMENT_MANAGE } from './equipment.service.js';
import { EquipmentHistoryService } from './history.service.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';

/** Historique technique des équipements (F09) : pannes, réparations, entretiens, pièces changées. */
@ApiTags('équipements : historique technique')
@ApiBearerAuth()
@Controller('v1/equipment/:id/history')
export class EquipmentHistoryController {
  constructor(private readonly history: EquipmentHistoryService) {}

  @Get()
  @RequireOrganizationPermission('equipment.read', 'equipment')
  @ApiOperation({
    summary:
      'Historique technique (déclaré par le restaurateur ou vérifié par la plateforme), du plus récent au plus ancien',
  })
  @ApiOkResponse({ type: PaginatedHistoryDto })
  list(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Query() query: HistoryQueryDto,
  ): Promise<PaginatedHistoryDto> {
    return this.history.list(access, id, query, toPage(query));
  }

  @Post()
  @Idempotent()
  @RequireOrganizationPermission(EQUIPMENT_MANAGE, 'equipment')
  @ApiOperation({
    summary:
      'Déclarer une panne, une réparation ou un entretien passé (date approximative possible)',
  })
  @ApiCreatedResponse({ type: HistoryEntryDto })
  declare(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: DeclareHistoryEntryDto,
  ): Promise<HistoryEntryDto> {
    return this.history.declare(access, id, body, auth.userId);
  }

  @Post(':entryId/withdraw')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(EQUIPMENT_MANAGE, 'equipment')
  @ApiOperation({
    summary:
      'Retirer une déclaration erronée (motif conservé ; une entrée vérifiée ne se retire pas)',
  })
  @ApiOkResponse({ type: HistoryEntryDto })
  withdraw(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Param('entryId', UUID_PARAM) entryId: string,
    @Body() body: WithdrawHistoryEntryDto,
  ): Promise<HistoryEntryDto> {
    return this.history.withdraw(access, id, entryId, body.reason, auth.userId);
  }
}
