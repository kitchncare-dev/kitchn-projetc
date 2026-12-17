import { Controller, Get, Query, StreamableFile } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiProduces,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
} from '../organizations/require-organization-permission.decorator.js';
import {
  FinanceHistoryDto,
  FinanceHistoryQueryDto,
  FinanceOperationsPageDto,
  FinanceOperationsQueryDto,
  FinanceQueryDto,
  FinanceSummaryDto,
} from './dto/finances.dto.js';
import { FinancesService } from './finances.service.js';

const REQUEST_READ = 'request.read';

/** Finances : montants engagés du mois (dépenses du restaurateur, recettes du technicien). */
@ApiTags('finances')
@ApiBearerAuth()
@Controller('v1')
export class FinancesController {
  constructor(private readonly finances: FinancesService) {}

  @Get('organizations/:id/finances')
  @RequireOrganizationPermission(REQUEST_READ)
  @ApiOperation({
    summary:
      'Dépenses du mois des établissements accessibles : déplacements dus et devis acceptés, par établissement et par équipement',
  })
  @ApiOkResponse({ type: FinanceSummaryDto })
  customer(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Query() query: FinanceQueryDto,
  ): Promise<FinanceSummaryDto> {
    return this.finances.forCustomer(access, auth.userId, query.month);
  }

  @Get('me/finances')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Recettes du mois du technicien : montant payé par le client et part perçue (déplacement moins la commission)',
  })
  @ApiOkResponse({ type: FinanceSummaryDto })
  technician(
    @CurrentAuth() auth: AuthContext,
    @Query() query: FinanceQueryDto,
  ): Promise<FinanceSummaryDto> {
    return this.finances.forTechnician(auth.userId, query.month);
  }

  @Get('organizations/:id/finances/history')
  @RequireOrganizationPermission(REQUEST_READ)
  @ApiOperation({
    summary: 'Dépenses par mois, page par page (du plus récent au plus ancien)',
  })
  @ApiOkResponse({ type: FinanceHistoryDto })
  customerHistory(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Query() query: FinanceHistoryQueryDto,
  ): Promise<FinanceHistoryDto> {
    return this.finances.historyForCustomer(access, auth.userId, query);
  }

  @Get('me/finances/history')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Recettes du technicien par mois, page par page' })
  @ApiOkResponse({ type: FinanceHistoryDto })
  technicianHistory(
    @CurrentAuth() auth: AuthContext,
    @Query() query: FinanceHistoryQueryDto,
  ): Promise<FinanceHistoryDto> {
    return this.finances.historyForTechnician(auth.userId, query);
  }

  @Get('organizations/:id/finances/operations')
  @RequireOrganizationPermission(REQUEST_READ)
  @ApiOperation({
    summary:
      'Opérations du mois du restaurateur, page par page (limit, offset)',
  })
  @ApiOkResponse({ type: FinanceOperationsPageDto })
  async customerOperations(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Query() query: FinanceOperationsQueryDto,
  ): Promise<FinanceOperationsPageDto> {
    return this.finances.operationsPage(
      await this.finances.customer(access, auth.userId),
      query,
    );
  }

  @Get('me/finances/operations')
  @AuthenticatedOnly()
  @ApiOperation({
    summary: 'Opérations du mois du technicien, page par page (limit, offset)',
  })
  @ApiOkResponse({ type: FinanceOperationsPageDto })
  technicianOperations(
    @CurrentAuth() auth: AuthContext,
    @Query() query: FinanceOperationsQueryDto,
  ): Promise<FinanceOperationsPageDto> {
    return this.finances.operationsPage(
      this.finances.technicianOf(auth.userId),
      query,
    );
  }

  @Get('organizations/:id/finances/export')
  @RequireOrganizationPermission(REQUEST_READ)
  @ApiOperation({ summary: 'Export CSV des dépenses du mois' })
  @ApiProduces('text/csv')
  async customerExport(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Query() query: FinanceQueryDto,
  ): Promise<StreamableFile> {
    const result = await this.finances.exportCsv(
      await this.finances.customer(access, auth.userId),
      query.month,
    );
    return csvFile(`depenses-${result.month}.csv`, result.csv);
  }

  @Get('me/finances/export')
  @AuthenticatedOnly()
  @ApiOperation({ summary: 'Export CSV des recettes du mois du technicien' })
  @ApiProduces('text/csv')
  async technicianExport(
    @CurrentAuth() auth: AuthContext,
    @Query() query: FinanceQueryDto,
  ): Promise<StreamableFile> {
    const result = await this.finances.exportCsv(
      this.finances.technicianOf(auth.userId),
      query.month,
    );
    return csvFile(`recettes-${result.month}.csv`, result.csv);
  }
}

function csvFile(name: string, csv: string): StreamableFile {
  return new StreamableFile(Buffer.from(csv, 'utf8'), {
    type: 'text/csv; charset=utf-8',
    disposition: `attachment; filename="${name}"`,
  });
}
