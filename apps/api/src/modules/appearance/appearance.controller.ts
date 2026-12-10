import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { RequirePermission } from '../../core/auth/permissions.decorator.js';
import { Public } from '../../core/auth/public.decorator.js';
import { APPEARANCE_MANAGE, AppearanceService } from './appearance.service.js';
import {
  AppearanceDto,
  PublicAppearanceDto,
  UpdateAppearanceDto,
} from './dto/appearance.dto.js';

/** Apparence du site : lecture publique (toutes les pages), modification par l'administration. */
@ApiTags('apparence')
@Controller('v1')
export class AppearanceController {
  constructor(private readonly appearance: AppearanceService) {}

  @Public()
  @Get('appearance')
  @ApiOperation({ summary: 'Palette de couleurs en vigueur pour tout le site' })
  @ApiOkResponse({ type: PublicAppearanceDto })
  async current(): Promise<PublicAppearanceDto> {
    const { palette } = await this.appearance.get();
    return { palette };
  }

  @Get('admin/appearance')
  @ApiBearerAuth()
  @RequirePermission(APPEARANCE_MANAGE)
  @ApiOperation({ summary: 'Apparence en vigueur, avec sa version' })
  @ApiOkResponse({ type: AppearanceDto })
  get(): Promise<AppearanceDto> {
    return this.appearance.get();
  }

  @Put('admin/appearance')
  @ApiBearerAuth()
  @RequirePermission(APPEARANCE_MANAGE)
  @ApiOperation({
    summary:
      'Changer la palette du site pour tous les visiteurs (nouvelle version, auditée)',
  })
  @ApiOkResponse({ type: AppearanceDto })
  update(
    @CurrentAuth() auth: AuthContext,
    @Body() body: UpdateAppearanceDto,
  ): Promise<AppearanceDto> {
    return this.appearance.update(body, auth.userId);
  }
}
