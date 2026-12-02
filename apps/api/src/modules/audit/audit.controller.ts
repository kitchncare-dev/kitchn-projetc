import { Controller, Get, Query } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { RequirePermission } from '../../core/auth/permissions.decorator.js';
import { toPage } from '../../core/pagination/pagination.js';
import { AuditService } from './audit.service.js';
import {
  AuditLogDto,
  AuditLogQueryDto,
  PaginatedAuditLogsDto,
} from './dto/audit-log.dto.js';

/** Back-office : consultation du journal d'audit (F05). */
@ApiTags('administration : audit')
@ApiBearerAuth()
@Controller('v1/admin/audit-logs')
export class AuditController {
  constructor(private readonly audit: AuditService) {}

  @Get()
  @RequirePermission('admin:audit.read')
  @ApiOperation({
    summary:
      'Consulter le journal d’audit (filtres : auteur, action, ressource, organisation, dates)',
  })
  @ApiOkResponse({ type: PaginatedAuditLogsDto })
  async list(@Query() query: AuditLogQueryDto): Promise<PaginatedAuditLogsDto> {
    const page = await this.audit.list(
      {
        actorUserId: query.actor_user_id,
        action: query.action,
        resourceType: query.resource_type,
        resourceId: query.resource_id,
        organizationId: query.organization_id,
        from: query.from,
        to: query.to,
      },
      toPage(query),
    );
    return {
      items: page.items.map((log) => AuditLogDto.from(log)),
      total: page.total,
    };
  }
}
