import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { RequirePermission } from '../../core/auth/permissions.decorator.js';
import {
  DISPATCH_MANAGE,
  DispatchSettingsService,
} from './dispatch-settings.service.js';
import {
  DispatchSettingsDto,
  UpdateDispatchSettingsDto,
} from './dto/dispatch-settings.dto.js';

/** Back-office des paramètres de la diffusion (F14) : chaque modification crée une version, auditée. */
@ApiTags('administration : diffusion')
@ApiBearerAuth()
@Controller('v1/admin/dispatch-settings')
export class AdminDispatchController {
  constructor(private readonly settings: DispatchSettingsService) {}

  @Get()
  @RequirePermission(DISPATCH_MANAGE)
  @ApiOperation({
    summary: 'Paramètres en vigueur (zones, durée des vagues, hausse)',
  })
  @ApiOkResponse({ type: DispatchSettingsDto })
  get(): Promise<DispatchSettingsDto> {
    return this.settings.get();
  }

  @Put()
  @RequirePermission(DISPATCH_MANAGE)
  @ApiOperation({
    summary:
      'Remplacer les paramètres (nouvelle version ; s’applique aux vagues suivantes)',
  })
  @ApiOkResponse({ type: DispatchSettingsDto })
  update(
    @CurrentAuth() auth: AuthContext,
    @Body() body: UpdateDispatchSettingsDto,
  ): Promise<DispatchSettingsDto> {
    return this.settings.update(body, auth.userId);
  }
}
