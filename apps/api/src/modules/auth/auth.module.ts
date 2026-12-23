import { Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerModule } from '@nestjs/throttler';
import { AuditModule } from '../audit/audit.module.js';
import { LegalModule } from '../legal/legal.module.js';
import { PermissionsModule } from '../permissions/permissions.module.js';
import { UsersModule } from '../users/users.module.js';
import { AccessTokenGuard } from './access-token.guard.js';
import { authRateLimit, resolveJwtSecret } from './auth-config.js';
import { AuthThrottlerGuard } from './auth-throttler.guard.js';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { MfaController } from './mfa.controller.js';
import { MfaService } from './mfa.service.js';
import { MailModule } from '../mail/mail.module.js';
import { EmailVerificationService } from './email-verification.service.js';
import {
  MailPasswordResetNotifier,
  PasswordResetNotifier,
} from './password-reset.notifier.js';
import { PasswordResetService } from './password-reset.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

@Module({
  imports: [
    AuditModule,
    UsersModule,
    LegalModule,
    MailModule,
    PermissionsModule,
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: resolveJwtSecret(),
        signOptions: { algorithm: 'HS256' },
      }),
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: authRateLimit() }]),
  ],
  controllers: [AuthController, MfaController],
  providers: [
    AuthService,
    MfaService,
    PasswordService,
    PasswordResetService,
    EmailVerificationService,
    // Lien de réinitialisation envoyé par e-mail (F12, ADR 0010)
    { provide: PasswordResetNotifier, useClass: MailPasswordResetNotifier },
    TokenService,
    AuthThrottlerGuard,
    // Garde globale : toute route de l'application exige une session, sauf @Public().
    { provide: APP_GUARD, useClass: AccessTokenGuard },
  ],
  exports: [AuthService, PasswordService],
})
export class AuthModule {}
