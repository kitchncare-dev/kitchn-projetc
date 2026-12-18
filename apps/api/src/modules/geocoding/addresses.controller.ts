import { Controller, Get, HttpStatus, Query, UseGuards } from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import {
  ApiOkResponse,
  ApiOperation,
  ApiServiceUnavailableResponse,
  ApiTags,
} from '@nestjs/swagger';
import { Public } from '../../core/auth/public.decorator.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { AuthThrottlerGuard } from '../auth/auth-throttler.guard.js';
import {
  AddressSuggestionDto,
  AddressSuggestionQueryDto,
  AddressSuggestionsDto,
} from './dto/address-suggestion.dto.js';
import { Geocoder, GeocodingUnavailableError } from './geocoder.js';

/**
 * Suggestions d'adresses pendant la saisie (ADR 0017). Publique : les formulaires d'inscription s'en servent avant
 * la création du compte. Limitée (tous les appels arrivent du serveur Next.js) pour rester sous la limite du service
 * de l'État.
 */
@ApiTags('adresses')
@Controller('v1/addresses')
export class AddressesController {
  constructor(private readonly geocoder: Geocoder) {}

  @Public()
  @UseGuards(AuthThrottlerGuard)
  @Throttle({ default: { limit: 600, ttl: 60_000 } })
  @Get('suggestions')
  @ApiOperation({
    summary:
      'Adresses de France correspondant au texte saisi (5 au plus), déjà localisées',
  })
  @ApiOkResponse({ type: AddressSuggestionsDto })
  @ApiServiceUnavailableResponse({
    description: 'Service d’adresses injoignable (geocoding_unavailable)',
  })
  async suggestions(
    @Query() query: AddressSuggestionQueryDto,
  ): Promise<AddressSuggestionsDto> {
    try {
      const items = await this.geocoder.suggest(query.q, query.limit ?? 5);
      return { items: items.map((s) => AddressSuggestionDto.from(s)) };
    } catch (error) {
      if (!(error instanceof GeocodingUnavailableError)) throw error;
      throw new ApiException(
        HttpStatus.SERVICE_UNAVAILABLE,
        'Les suggestions d’adresses sont momentanément indisponibles : saisir l’adresse en entier',
        'geocoding_unavailable',
      );
    }
  }
}
