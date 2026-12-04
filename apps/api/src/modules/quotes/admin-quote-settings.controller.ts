import { Body, Controller, Get, Put } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { RequirePermission } from '../../core/auth/permissions.decorator.js';
import { QuoteSettingsDto, QuoteSettingsInputDto } from './dto/quote.dto.js';
import {
  QUOTE_MANAGE,
  QuoteSettingsService,
} from './quote-settings.service.js';

/** Back-office des délais des devis (F15) : chaque modification crée une version, auditée. */
@ApiTags('administration : devis')
@ApiBearerAuth()
@Controller('v1/admin/quote-settings')
export class AdminQuoteSettingsController {
  constructor(private readonly settings: QuoteSettingsService) {}

  @Get()
  @RequirePermission(QUOTE_MANAGE)
  @ApiOperation({ summary: 'Délais en vigueur (choix, planification)' })
  @ApiOkResponse({ type: QuoteSettingsDto })
  get(): Promise<QuoteSettingsDto> {
    return this.settings.get();
  }

  @Put()
  @RequirePermission(QUOTE_MANAGE)
  @ApiOperation({
    summary:
      'Remplacer les délais (nouvelle version ; s’applique aux devis suivants)',
  })
  @ApiOkResponse({ type: QuoteSettingsDto })
  update(
    @CurrentAuth() auth: AuthContext,
    @Body() body: QuoteSettingsInputDto,
  ): Promise<QuoteSettingsDto> {
    return this.settings.update(body, auth.userId);
  }
}
