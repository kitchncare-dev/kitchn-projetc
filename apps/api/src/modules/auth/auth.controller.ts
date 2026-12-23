import {
  Body,
  Controller,
  Delete,
  Get,
  Headers,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  UseGuards,
} from '@nestjs/common';
import {
  ApiAcceptedResponse,
  ApiBearerAuth,
  ApiCreatedResponse,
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
import { AuthThrottlerGuard } from './auth-throttler.guard.js';
import { AuthService, type ClientInfo } from './auth.service.js';
import {
  ConfirmPasswordResetDto,
  RequestPasswordResetDto,
} from './dto/password-reset.dto.js';
import { PasswordResetService } from './password-reset.service.js';
import { ConfirmEmailVerificationDto } from './dto/email-verification.dto.js';
import { EmailVerificationService } from './email-verification.service.js';
import {
  AuthResponseDto,
  SessionDto,
  TokensDto,
} from './dto/auth-response.dto.js';
import { ChangePasswordDto } from './dto/change-password.dto.js';
import { LoginDto } from './dto/login.dto.js';
import { RefreshDto } from './dto/refresh.dto.js';
import { RegisterDto } from './dto/register.dto.js';

function clientInfo(userAgent: string | undefined): ClientInfo {
  return { userAgent: userAgent ? userAgent.slice(0, 500) : null };
}

@ApiTags('authentification')
@Controller('v1')
export class AuthController {
  constructor(
    private readonly auth: AuthService,
    private readonly passwordReset: PasswordResetService,
    private readonly emailVerification: EmailVerificationService,
  ) {}

  @Public()
  @UseGuards(AuthThrottlerGuard)
  @Post('auth/register')
  @ApiOperation({ summary: 'Créer un compte et ouvrir une session' })
  @ApiCreatedResponse({ type: AuthResponseDto })
  async register(
    @Body() body: RegisterDto,
    @Headers('user-agent') userAgent?: string,
  ): Promise<AuthResponseDto> {
    const response = await this.auth.register(body, clientInfo(userAgent));
    // Lien de vérification de l'adresse envoyé dès l'inscription (F12)
    await this.emailVerification.requestAfterRegistration(response.user.id);
    return response;
  }

  @Public()
  @UseGuards(AuthThrottlerGuard)
  @Post('auth/login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Se connecter' })
  @ApiOkResponse({ type: AuthResponseDto })
  login(
    @Body() body: LoginDto,
    @Headers('user-agent') userAgent?: string,
  ): Promise<AuthResponseDto> {
    return this.auth.login(
      body.email,
      body.password,
      body.device,
      clientInfo(userAgent),
    );
  }

  @Public()
  @Post('auth/refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({
    summary:
      'Renouveler les jetons (le refresh token présenté devient inutilisable)',
  })
  @ApiOkResponse({ type: TokensDto })
  refresh(
    @Body() body: RefreshDto,
    @Headers('user-agent') userAgent?: string,
  ): Promise<TokensDto> {
    return this.auth.refresh(body.refresh_token, clientInfo(userAgent));
  }

  @Public()
  @UseGuards(AuthThrottlerGuard)
  @Post('auth/password-reset/request')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiOperation({
    summary: 'Demander un lien de réinitialisation du mot de passe',
    description:
      'Réponse identique que le compte existe ou non. Lien valable 30 minutes, envoyé par e-mail.',
  })
  @ApiAcceptedResponse()
  requestPasswordReset(@Body() body: RequestPasswordResetDto): Promise<void> {
    return this.passwordReset.request(body.email);
  }

  @Public()
  @Post('auth/password-reset/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({
    summary:
      'Définir un nouveau mot de passe avec le jeton reçu (ferme toutes les sessions)',
  })
  @ApiNoContentResponse()
  confirmPasswordReset(@Body() body: ConfirmPasswordResetDto): Promise<void> {
    return this.passwordReset.confirm(body.token, body.new_password);
  }

  @UseGuards(AuthThrottlerGuard)
  @AuthenticatedOnly()
  @Post('auth/email-verification/request')
  @HttpCode(HttpStatus.ACCEPTED)
  @ApiBearerAuth()
  @ApiOperation({
    summary: "Recevoir un nouveau lien de vérification de l'adresse e-mail",
    description:
      'Lien valable 48 heures ; les liens précédents deviennent caducs. 409 email_already_verified si déjà vérifiée.',
  })
  @ApiAcceptedResponse()
  requestEmailVerification(@CurrentAuth() auth: AuthContext): Promise<void> {
    return this.emailVerification.request(auth.userId);
  }

  @Public()
  @UseGuards(AuthThrottlerGuard)
  @Post('auth/email-verification/confirm')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiOperation({ summary: "Confirmer l'adresse e-mail avec le jeton reçu" })
  @ApiNoContentResponse()
  confirmEmailVerification(
    @Body() body: ConfirmEmailVerificationDto,
  ): Promise<void> {
    return this.emailVerification.confirm(body.token);
  }

  @AuthenticatedOnly()
  @AllowedWithTemporaryPassword()
  @Post('auth/logout')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Fermer la session courante' })
  @ApiNoContentResponse()
  logout(@CurrentAuth() auth: AuthContext): Promise<void> {
    return this.auth.logout(auth);
  }

  @AuthenticatedOnly()
  @AllowedWithTemporaryPassword()
  @Post('auth/logout-all')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Fermer toutes ses sessions' })
  @ApiNoContentResponse()
  logoutAll(@CurrentAuth() auth: AuthContext): Promise<void> {
    return this.auth.logoutAll(auth.userId);
  }

  @AuthenticatedOnly()
  @Get('auth/sessions')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Lister ses sessions actives' })
  @ApiOkResponse({ type: [SessionDto] })
  sessions(@CurrentAuth() auth: AuthContext): Promise<SessionDto[]> {
    return this.auth.listSessions(auth);
  }

  @AuthenticatedOnly()
  @Delete('auth/sessions/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Révoquer une de ses sessions' })
  @ApiNoContentResponse()
  revokeSession(
    @CurrentAuth() auth: AuthContext,
    @Param('id', new ParseUUIDPipe()) id: string,
  ): Promise<void> {
    return this.auth.revokeSession(auth.userId, id);
  }

  @UseGuards(AuthThrottlerGuard)
  @AuthenticatedOnly()
  @AllowedWithTemporaryPassword()
  @Post('me/password')
  @HttpCode(HttpStatus.NO_CONTENT)
  @ApiBearerAuth()
  @ApiOperation({
    summary: 'Changer son mot de passe (ferme ses autres sessions)',
  })
  @ApiNoContentResponse()
  changePassword(
    @CurrentAuth() auth: AuthContext,
    @Body() body: ChangePasswordDto,
  ): Promise<void> {
    return this.auth.changePassword(
      auth,
      body.current_password,
      body.new_password,
    );
  }
}
