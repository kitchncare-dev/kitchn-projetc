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
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { ASSIGNMENT_READ } from '../dispatch/assignments.controller.js';
import {
  RequireOrganizationPermission,
  UUID_PARAM,
} from '../organizations/require-organization-permission.decorator.js';
import {
  CreateDiagnosisDto,
  CreateQuoteDto,
  ProposeQuoteSlotsDto,
  DiagnosisDto,
  QuoteDto,
  QuoteSlotInputDto,
} from './dto/quote.dto.js';
import { QUOTE_WRITE, QuotesService } from './quotes.service.js';

/** Rapport de diagnostic et devis du technicien affecté (F15), après l'arrivée sur place validée. */
@ApiTags('techniciens : diagnostic et devis')
@ApiBearerAuth()
@Controller('v1/assignments/:id')
export class TechnicianQuotesController {
  constructor(private readonly quotes: QuotesService) {}

  @Get('diagnosis')
  @RequireOrganizationPermission(ASSIGNMENT_READ, 'assignment')
  @ApiOperation({ summary: 'Rapport de diagnostic' })
  @ApiOkResponse({ type: DiagnosisDto })
  diagnosis(@Param('id', UUID_PARAM) id: string): Promise<DiagnosisDto> {
    return this.quotes.diagnosisForAssignment(id);
  }

  @Post('diagnosis')
  @RequireOrganizationPermission(QUOTE_WRITE, 'assignment')
  @ApiOperation({
    summary:
      'Envoyer le rapport rapide : cause du problème, identifiée ou non (une fois)',
  })
  @ApiCreatedResponse({ type: DiagnosisDto })
  submitDiagnosis(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: CreateDiagnosisDto,
  ): Promise<DiagnosisDto> {
    return this.quotes.submitDiagnosis(id, auth.userId, body);
  }

  @Get('quote')
  @RequireOrganizationPermission(ASSIGNMENT_READ, 'assignment')
  @ApiOperation({ summary: 'Devis (version en vigueur, historique)' })
  @ApiOkResponse({ type: QuoteDto })
  quote(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<QuoteDto> {
    return this.quotes.quoteForAssignment(id, auth.userId);
  }

  @Post('quote')
  @RequireOrganizationPermission(QUOTE_WRITE, 'assignment')
  @ApiOperation({
    summary:
      'Envoyer le devis (lignes, créneaux) : le restaurateur a 15 min pour choisir',
  })
  @ApiCreatedResponse({ type: QuoteDto })
  createQuote(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: CreateQuoteDto,
  ): Promise<QuoteDto> {
    return this.quotes.createQuote(id, auth.userId, body);
  }

  @Post('quote/revise')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(QUOTE_WRITE, 'assignment')
  @ApiOperation({
    summary:
      'Nouvelle version d’un devis rouvert (nouveaux créneaux) : à planifier, nouveau délai',
  })
  @ApiOkResponse({ type: QuoteDto })
  revise(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: CreateQuoteDto,
  ): Promise<QuoteDto> {
    return this.quotes.reviseQuote(id, auth.userId, body);
  }

  @Post('quote/slots')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(QUOTE_WRITE, 'assignment')
  @ApiOperation({
    summary:
      'Créneaux d’un devis à planifier envoyé sans créneau (réparation proposée tout de suite) : prix inchangé, nouveau délai',
  })
  @ApiOkResponse({ type: QuoteDto })
  proposeSlots(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: ProposeQuoteSlotsDto,
  ): Promise<QuoteDto> {
    return this.quotes.proposeSlots(id, auth.userId, body);
  }

  @Post('quote/accept-slot')
  @HttpCode(HttpStatus.OK)
  @RequireOrganizationPermission(QUOTE_WRITE, 'assignment')
  @ApiOperation({
    summary:
      'Accepter le créneau proposé par le restaurateur : intervention planifiée (409 s’il en a proposé un autre)',
  })
  @ApiOkResponse({ type: QuoteDto })
  acceptSlot(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
    @Body() body: QuoteSlotInputDto,
  ): Promise<QuoteDto> {
    return this.quotes.acceptSlot(id, auth.userId, body);
  }
}
