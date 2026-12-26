import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { CurrentAuth, type AuthContext } from '../../core/auth/auth-context.js';
import { AuthenticatedOnly } from '../../core/auth/permissions.decorator.js';
import { AuthThrottlerGuard } from './auth-throttler.guard.js';
import {
  MfaCodeDto,
  MfaRecoverDto,
  MfaSetupDto,
  MfaStatusDto,
  MfaVerifyResultDto,
} from './dto/mfa.dto.js';
import { MfaService } from './mfa.service.js';

/** Fenêtre du nombre d'essais (10 par compte et par instance) : un code à 6 chiffres ne doit pas se deviner. */
const MFA_WINDOW_MS = 15 * 60_000;

/** Second facteur (TOTP) des comptes administrateurs (F06, lot 3). */
@ApiTags('authentification : second facteur')
@ApiBearerAuth()
@Controller('v1/auth/mfa')
export class MfaController {
  constructor(private readonly mfa: MfaService) {}

  @Get()
  @AuthenticatedOnly()
  @ApiOperation({
    summary: 'État du second facteur (compte et session en cours)',
  })
  @ApiOkResponse({ type: MfaStatusDto })
  status(@CurrentAuth() auth: AuthContext): Promise<MfaStatusDto> {
    return this.mfa.status(auth);
  }

  @Post('setup')
  @AuthenticatedOnly()
  @ApiOperation({
    summary:
      'Générer le secret TOTP (activation en attente du premier code ; refusé si déjà activé)',
  })
  @ApiCreatedResponse({ type: MfaSetupDto })
  setup(@CurrentAuth() auth: AuthContext): Promise<MfaSetupDto> {
    return this.mfa.setup(auth);
  }

  @Post('verify')
  @HttpCode(HttpStatus.OK)
  @AuthenticatedOnly()
  @UseGuards(AuthThrottlerGuard)
  @Throttle({ default: { ttl: MFA_WINDOW_MS } })
  @ApiOperation({
    summary:
      'Valider un code TOTP : active le second facteur (renvoie la phrase de secours une fois), puis valide chaque session',
  })
  @ApiOkResponse({ type: MfaVerifyResultDto })
  verify(
    @CurrentAuth() auth: AuthContext,
    @Body() body: MfaCodeDto,
  ): Promise<MfaVerifyResultDto> {
    return this.mfa.verify(auth, body.code);
  }

  @Post('recover')
  @HttpCode(HttpStatus.OK)
  @AuthenticatedOnly()
  @UseGuards(AuthThrottlerGuard)
  @Throttle({ default: { ttl: MFA_WINDOW_MS } })
  @ApiOperation({
    summary:
      'Utiliser la phrase de secours : désactive le second facteur et ferme les autres sessions (réenrôlement exigé)',
  })
  @ApiOkResponse({ type: MfaStatusDto })
  recover(
    @CurrentAuth() auth: AuthContext,
    @Body() body: MfaRecoverDto,
  ): Promise<MfaStatusDto> {
    return this.mfa.recover(auth, body.recovery_phrase);
  }
}
