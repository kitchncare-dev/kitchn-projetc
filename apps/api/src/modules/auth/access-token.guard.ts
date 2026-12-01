import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../../core/auth/auth-context.js';
import { IS_PUBLIC_KEY } from '../../core/auth/public.decorator.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { AuthService } from './auth.service.js';
import { TokenService } from './token.service.js';

/**
 * Garde globale : toute route exige un access token valide d'une session active, sauf @Public().
 * La session et le statut du compte sont relus en base à chaque requête (révocation immédiate).
 */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly auth: AuthService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const isPublic = this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, [
      context.getHandler(),
      context.getClass(),
    ]);
    if (isPublic) return true;

    const request = context.switchToHttp().getRequest<AuthenticatedRequest>();
    const [scheme, token] = (request.headers.authorization ?? '').split(' ');
    if (scheme !== 'Bearer' || !token) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'Authentification requise',
        'unauthorized',
      );
    }

    let payload: { sub: string; sid: string };
    try {
      payload = await this.tokens.verifyAccessToken(token);
    } catch {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'Jeton invalide ou expiré',
        'invalid_token',
      );
    }
    if (!(await this.auth.isSessionActive(payload.sub, payload.sid))) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'Session expirée ou révoquée',
        'session_revoked',
      );
    }
    request.auth = { userId: payload.sub, sessionId: payload.sid };
    return true;
  }
}
