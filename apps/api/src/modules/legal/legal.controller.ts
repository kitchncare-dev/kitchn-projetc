import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiNoContentResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import {
  AllowedWithTemporaryPassword,
  AuthenticatedOnly,
} from '../../core/auth/permissions.decorator.js';
import { Public } from '../../core/auth/public.decorator.js';
import { AcceptLegalDocumentsDto } from './dto/accept-legal-documents.dto.js';
import { LegalDocumentDto } from './dto/legal-document.dto.js';
import { LegalService } from './legal.service.js';

@ApiTags('documents légaux')
@Controller('v1')
export class LegalController {
  constructor(private readonly legal: LegalService) {}

  @Public()
  @Get('legal-documents/current')
  @ApiOperation({
    summary:
      'Versions en vigueur des CGU et de la politique de confidentialité',
  })
  @ApiOkResponse({ type: [LegalDocumentDto] })
  async current(): Promise<LegalDocumentDto[]> {
    return (await this.legal.currentDocuments()).map((document) =>
      LegalDocumentDto.from(document),
    );
  }

  @AuthenticatedOnly()
  @AllowedWithTemporaryPassword()
  @Post('me/legal-acceptances')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Accepter des versions de documents légaux' })
  @ApiNoContentResponse()
  async accept(
    @CurrentAuth() auth: AuthContext,
    @Body() body: AcceptLegalDocumentsDto,
  ): Promise<void> {
    await this.legal.recordAcceptances(auth.userId, body.legal_document_ids);
  }
}
