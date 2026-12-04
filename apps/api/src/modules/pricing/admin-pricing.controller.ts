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
  TravelFeeSettingsDto,
  UpdateTravelFeeSettingsDto,
} from './dto/travel-fee.dto.js';
import { PRICING_MANAGE, PricingService } from './pricing.service.js';

/** Back-office du barème des frais de déplacement (F13 B) : chaque modification crée une version, auditée. */
@ApiTags('administration : tarification')
@ApiBearerAuth()
@Controller('v1/admin/travel-fees')
export class AdminPricingController {
  constructor(private readonly pricing: PricingService) {}

  @Get()
  @RequirePermission(PRICING_MANAGE)
  @ApiOperation({ summary: 'Barème en vigueur (zones, urgences, bornes)' })
  @ApiOkResponse({ type: TravelFeeSettingsDto })
  get(): Promise<TravelFeeSettingsDto> {
    return this.pricing.settings();
  }

  @Put()
  @RequirePermission(PRICING_MANAGE)
  @ApiOperation({
    summary:
      'Remplacer le barème (nouvelle version ; les demandes déjà envoyées gardent leurs frais)',
  })
  @ApiOkResponse({ type: TravelFeeSettingsDto })
  update(
    @CurrentAuth() auth: AuthContext,
    @Body() body: UpdateTravelFeeSettingsDto,
  ): Promise<TravelFeeSettingsDto> {
    return this.pricing.updateSettings(body, auth.userId);
  }
}
