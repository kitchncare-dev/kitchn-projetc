import {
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
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { toPage } from '../../core/pagination/pagination.js';
import {
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import {
  OfferDto,
  OfferQueryDto,
  PaginatedOffersDto,
} from './dto/offer.dto.js';
import { OffersService } from './offers.service.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';

/** Demandes proposées au technicien (F14). Le premier qui accepte obtient la demande (R07). */
@ApiTags('techniciens : propositions')
@ApiBearerAuth()
@Controller('v1')
export class OffersController {
  constructor(private readonly offers: OffersService) {}

  @Get('me/offers')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Ses propositions (en attente par défaut), qu’il soit en ligne ou hors ligne',
  })
  @ApiOkResponse({ type: PaginatedOffersDto })
  list(
    @CurrentAuth() auth: AuthContext,
    @Query() query: OfferQueryDto,
  ): Promise<PaginatedOffersDto> {
    return this.offers.listMine(auth.userId, query, toPage(query));
  }

  @Get('offers/:id')
  @RequireOrganizationPermission('offer.read', 'technician_offer')
  @ApiOperation({
    summary:
      'Détail d’une proposition (ville seulement ; adresse et contact après acceptation)',
  })
  @ApiOkResponse({ type: OfferDto })
  get(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<OfferDto> {
    return this.offers.get(id, auth.userId);
  }

  @Post('offers/:id/accept')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission('offer.respond', 'technician_offer')
  @ApiOperation({
    summary:
      'Accepter la demande : le premier qui accepte l’obtient (affectation atomique)',
  })
  @ApiOkResponse({ type: OfferDto })
  accept(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<OfferDto> {
    return this.offers.accept(id, auth.userId);
  }

  @Post('offers/:id/decline')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission('offer.respond', 'technician_offer')
  @ApiOperation({ summary: 'Décliner la proposition' })
  @ApiOkResponse({ type: OfferDto })
  decline(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<OfferDto> {
    return this.offers.decline(id, auth.userId);
  }
}
