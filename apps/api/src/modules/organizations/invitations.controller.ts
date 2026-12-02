import { Controller, HttpCode, HttpStatus, Param, Post } from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { InvitationDto } from './dto/member.dto.js';
import { InvitationsService } from './invitations.service.js';
import { UUID_PARAM } from './require-organization-permission.decorator.js';

/** Réponse à une invitation par le compte qui porte l'adresse invitée (sinon : invitation introuvable). */
@AuthenticatedOnly()
@ApiTags('organisations')
@ApiBearerAuth()
@Controller('v1/invitations/:id')
export class InvitationsController {
  constructor(private readonly invitations: InvitationsService) {}

  @Post('accept')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary: 'Accepter une invitation : devenir membre avec le rôle prévu',
  })
  @ApiOkResponse({ type: InvitationDto })
  accept(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<InvitationDto> {
    return this.invitations.accept(id, auth.userId);
  }

  @Post('decline')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Refuser une invitation' })
  @ApiOkResponse({ type: InvitationDto })
  decline(
    @CurrentAuth() auth: AuthContext,
    @Param('id', UUID_PARAM) id: string,
  ): Promise<InvitationDto> {
    return this.invitations.decline(id, auth.userId);
  }
}
