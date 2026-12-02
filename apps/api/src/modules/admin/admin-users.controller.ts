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
import { AdminUsersService } from './admin-users.service.js';
import {
  AdminUserDetailDto,
  AdminUserDto,
  AdminUserQueryDto,
  PaginatedAdminUsersDto,
  SuspensionReasonDto,
} from './dto/admin-user.dto.js';

/** Back-office : comptes utilisateurs (F06). */
@ApiTags('administration : comptes')
@ApiBearerAuth()
@Controller('v1/admin/users')
export class AdminUsersController {
  constructor(private readonly adminUsers: AdminUsersService) {}

  @Get()
  @RequirePermission('admin:user.read')
  @ApiOperation({
    summary: 'Rechercher des comptes (adresse, prénom, nom ; statut)',
  })
  @ApiOkResponse({ type: PaginatedAdminUsersDto })
  async search(
    @Query() query: AdminUserQueryDto,
  ): Promise<PaginatedAdminUsersDto> {
    const page = await this.adminUsers.search(
      { q: query.q, status: query.status },
      toPage(query),
    );
    return {
      items: page.items.map((user) => AdminUserDto.fromUser(user)),
      total: page.total,
    };
  }

  @Get(':id')
  @RequirePermission('admin:user.read')
  @ApiOperation({
    summary:
      'Détail d’un compte : rôles plateforme, organisations, sessions ouvertes',
  })
  @ApiOkResponse({ type: AdminUserDetailDto })
  detail(
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<AdminUserDetailDto> {
    return this.adminUsers.detail(id);
  }

  @Post(':id/suspend')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('admin:user.suspend')
  @ApiOperation({
    summary:
      'Suspendre un compte (motif obligatoire, audité) : ses sessions sont fermées',
  })
  @ApiOkResponse({ type: AdminUserDetailDto })
  suspend(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SuspensionReasonDto,
  ): Promise<AdminUserDetailDto> {
    return this.adminUsers.suspend(auth.userId, id, body.reason);
  }

  @Post(':id/reactivate')
  @HttpCode(HttpStatus.OK)
  @RequirePermission('admin:user.suspend')
  @ApiOperation({ summary: 'Réactiver un compte suspendu (motif, audité)' })
  @ApiOkResponse({ type: AdminUserDetailDto })
  reactivate(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
    @Body() body: SuspensionReasonDto,
  ): Promise<AdminUserDetailDto> {
    return this.adminUsers.reactivate(auth.userId, id, body.reason);
  }
}
