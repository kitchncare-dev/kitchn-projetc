import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import type { OrganizationAccess } from '../organizations/organization-access.service.js';
import {
  CurrentOrganizationAccess,
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import { REQUEST_READ } from '../requests/service-request.mapper.js';
import {
  ChooseSlotDto,
  QuoteSlotInputDto,
  DiagnosisDto,
  QuoteDto,
  RefuseQuoteDto,
} from './dto/quote.dto.js';
import { QUOTE_APPROVE, QuotesService } from './quotes.service.js';
import { Idempotent } from '../../core/idempotency/idempotent.decorator.js';

/** Diagnostic et devis vus et décidés par le restaurateur (F15, R05). */
@ApiTags('demandes : diagnostic et devis')
@ApiBearerAuth()
@Controller('v1')
export class QuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Get('service-requests/:id/diagnosis')
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({ summary: 'Rapport de diagnostic du technicien' })
  @ApiOkResponse({ type: DiagnosisDto })
  diagnosis(@Param('id', UUID_PARAM) id: string): Promise<DiagnosisDto> {
    return this.quotes.diagnosisForRequest(id);
  }

  @Get('service-requests/:id/quote')
  @RequireOrganizationPermission(REQUEST_READ, 'service_request')
  @ApiOperation({ summary: 'Devis de la demande (version en vigueur)' })
  @ApiOkResponse({ type: QuoteDto })
  quoteOfRequest(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<QuoteDto> {
    return this.quotes.quoteForRequest(id, access);
  }

  @Get('quotes/:id')
  @RequireOrganizationPermission(REQUEST_READ, 'quote')
  @ApiOperation({ summary: 'Détail d’un devis' })
  @ApiOkResponse({ type: QuoteDto })
  get(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<QuoteDto> {
    return this.quotes.get(id, access);
  }

  @Post('quotes/:id/accept')
  @Idempotent()
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(QUOTE_APPROVE, 'quote')
  @ApiOperation({
    summary:
      'Intervention immédiate : déplacement compris dans le total (dans le délai de choix)',
  })
  @ApiOkResponse({ type: QuoteDto })
  accept(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<QuoteDto> {
    return this.quotes.accept(id, access, auth.userId);
  }

  @Post('quotes/:id/schedule')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(QUOTE_APPROVE, 'quote')
  @ApiOperation({
    summary:
      'À planifier : déplacement prélevé seul ; 48 h pour choisir un créneau ou refuser',
  })
  @ApiOkResponse({ type: QuoteDto })
  schedule(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<QuoteDto> {
    return this.quotes.schedule(id, access, auth.userId);
  }

  @Post('quotes/:id/renew-start-code')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(QUOTE_APPROVE, 'quote')
  @ApiOperation({
    summary:
      'Nouveau code de démarrage d’une intervention planifiée (le précédent ne marche plus)',
  })
  @ApiOkResponse({ type: QuoteDto })
  renewStartCode(
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<QuoteDto> {
    return this.quotes.renewStartCode(id, access);
  }

  @Post('quotes/:id/choose-slot')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(QUOTE_APPROVE, 'quote')
  @ApiOperation({
    summary: 'Choisir l’un des créneaux proposés (devis à planifier)',
  })
  @ApiOkResponse({ type: QuoteDto })
  chooseSlot(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: ChooseSlotDto,
  ): Promise<QuoteDto> {
    return this.quotes.chooseSlot(id, access, auth.userId, body.slot_id);
  }

  @Post('quotes/:id/propose-slot')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(QUOTE_APPROVE, 'quote')
  @ApiOperation({
    summary:
      'Proposer un créneau au technicien (devis à planifier) : remplace la proposition précédente, nouveau délai',
  })
  @ApiOkResponse({ type: QuoteDto })
  proposeSlot(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: QuoteSlotInputDto,
  ): Promise<QuoteDto> {
    return this.quotes.proposeSlot(id, access, auth.userId, body);
  }

  @Post('quotes/:id/refuse')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(QUOTE_APPROVE, 'quote')
  @ApiOperation({
    summary: 'Refuser le devis (déplacement prélevé seul)',
  })
  @ApiOkResponse({ type: QuoteDto })
  refuse(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: RefuseQuoteDto,
  ): Promise<QuoteDto> {
    return this.quotes.refuse(
      id,
      access,
      auth.userId,
      body.reason?.trim() || null,
    );
  }

  @Post('quotes/:id/reopen')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(QUOTE_APPROVE, 'quote')
  @ApiOperation({
    summary: 'Rouvrir un devis expiré : toujours refusé depuis R22',
    description:
      'Un devis expiré clôt la demande pour de bon (R22, 2026-12-15) : la route répond 409 `request_closed`. ' +
      'Conservée pour les anciens clients ; à retirer dans une version ultérieure.',
    deprecated: true,
  })
  @ApiOkResponse({ type: QuoteDto })
  reopen(
    @CurrentAuth() auth: AuthContext,
    @CurrentOrganizationAccess() access: OrganizationAccess,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<QuoteDto> {
    return this.quotes.reopen(id, access, auth.userId);
  }
}
