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
import {
  PasswordResetNotifier,
  UnconfiguredPasswordResetNotifier,
} from './password-reset.notifier.js';
import { PasswordResetService } from './password-reset.service.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

@Module({
  imports: [
    AuditModule,
    UsersModule,
    LegalModule,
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
    // Remplacé par l'implémentation e-mail quand le fournisseur sera choisi (ADR)
    {
      provide: PasswordResetNotifier,
      useClass: UnconfiguredPasswordResetNotifier,
    },
    TokenService,
    AuthThrottlerGuard,
    // Garde globale : toute route de l'application exige une session, sauf @Public().
    { provide: APP_GUARD, useClass: AccessTokenGuard },
  ],
  exports: [AuthService],
})
export class AuthModule {}
