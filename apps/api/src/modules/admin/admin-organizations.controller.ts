import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { RequirePermission } from '../../core/auth/permissions.decorator.js';
import { toPage } from '../../core/pagination/pagination.js';
import { AdminOrganizationsService } from './admin-organizations.service.js';
import {
  AdminOrganizationDetailDto,
  AdminOrganizationDto,
  AdminOrganizationQueryDto,
  PaginatedAdminOrganizationsDto,
} from './dto/admin-organization.dto.js';
import { SuspensionReasonDto } from './dto/admin-user.dto.js';

/** Back-office : organisations (F06, lot 2). */
@ApiTags('administration : organisations')
@ApiBearerAuth()
@Controller('v1/admin/organizations')
export class AdminOrganizationsController {
  constructor(private readonly adminOrganizations: AdminOrganizationsService) {}

  @Get()
  @RequirePermission('admin:organization.read')
  @ApiOperation({
    summary: 'Rechercher des organisations (nom, SIRET, ville ; type, statut)',
  })
  @ApiOkResponse({ type: PaginatedAdminOrganizationsDto })
  async search(
    @Query() query: AdminOrganizationQueryDto,
  ): Promise<PaginatedAdminOrganizationsDto> {
    const page = await this.adminOrganizations.search(
      { q: query.q, type: query.type, status: query.status },
      toPage(query),
    );
    return {
      items: page.items.map((organization) =>
        AdminOrganizationDto.fromOrganization(organization),
      ),
      total: page.total,
    };
  }

  @Get(':id')
  @RequirePermission('admin:organization.read')
  @ApiOperation({
    summary: 'Détail d’une organisation, ses membres et établissements',
  })
  @ApiOkResponse({ type: AdminOrganizationDetailDto })
  detail(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<AdminOrganizationDetailDto> {
    return this.adminOrganizations.detail(id);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('admin:organization.suspend')
  @ApiOperation({
    summary:
      'Suspendre une organisation (motif obligatoire, audité) : lecture seule pour ses membres',
  })
  @ApiOkResponse({ type: AdminOrganizationDetailDto })
  suspend(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SuspensionReasonDto,
  ): Promise<AdminOrganizationDetailDto> {
    return this.adminOrganizations.suspend(auth.userId, id, body.reason);
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('admin:organization.suspend')
  @ApiOperation({ summary: 'Réactiver une organisation (motif, audité)' })
  @ApiOkResponse({ type: AdminOrganizationDetailDto })
  reactivate(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SuspensionReasonDto,
  ): Promise<AdminOrganizationDetailDto> {
    return this.adminOrganizations.reactivate(auth.userId, id, body.reason);
  }
}
