import {
  CanActivate,
  ExecutionContext,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import type { AuthenticatedRequest } from '../../core/auth/auth-context.js';
import {
  ALLOWED_WITH_TEMPORARY_PASSWORD_KEY,
  AUTHENTICATED_ONLY_KEY,
  REQUIRED_ORGANIZATION_PERMISSION_KEY,
  REQUIRED_PERMISSION_KEY,
} from '../../core/auth/permissions.decorator.js';
import { IS_PUBLIC_KEY } from '../../core/auth/public.decorator.js';
import { requestContext } from '../../core/database/request-context.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import { AuthService } from './auth.service.js';
import { TokenService } from './token.service.js';

/**
 * Garde globale :
 * 1. @Public() : accès libre ;
 * 2. sinon, access token valide d'une session active (session et statut du compte relus en base) ;
 * 3. puis @RequirePermission(code) : permission plateforme exigée (SUPER_ADMIN les a toutes) et second facteur
 *    validé pour la session (MFA, F06),
 *    @AuthenticatedOnly() : tout utilisateur connecté,
 *    ou @RequireOrganizationPermission(...) : permission dans une organisation, vérifiée par OrganizationAccessGuard.
 * Une route qui ne déclare rien est refusée (erreur de développement, signalée dans les journaux).
 */
@Injectable()
export class AccessTokenGuard implements CanActivate {
  private readonly logger = new Logger(AccessTokenGuard.name);

  constructor(
    private readonly reflector: Reflector,
    private readonly tokens: TokenService,
    private readonly auth: AuthService,
    private readonly permissions: PermissionsService,
  ) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets))
      return true;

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
    const session = await this.auth.getActiveSession(payload.sub, payload.sid);
    if (!session) {
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'Session expirée ou révoquée',
        'session_revoked',
      );
    }
    request.auth = { userId: payload.sub, sessionId: payload.sid };
    // Utilisateur de la requête pour la base de données (Row-Level Security, ADR 0007)
    const store = requestContext.getStore();
    if (store) store.userId = payload.sub;
    // Mot de passe provisoire (compte créé par une société) : à changer avant tout autre usage
    if (
      session.mustChangePassword &&
      !this.reflector.getAllAndOverride<boolean>(
        ALLOWED_WITH_TEMPORARY_PASSWORD_KEY,
        targets,
      )
    ) {
      throw new ApiException(
        HttpStatus.FORBIDDEN,
        'Choisissez votre mot de passe avant de continuer',
        'password_change_required',
      );
    }

    const permission = this.reflector.getAllAndOverride<string | undefined>(
      REQUIRED_PERMISSION_KEY,
      targets,
    );
    if (permission) {
      if (
        !(await this.permissions.hasPlatformPermission(payload.sub, permission))
      ) {
        throw new ApiException(
          HttpStatus.FORBIDDEN,
          'Accès interdit',
          'forbidden',
        );
      }
      // Routes d'administration : second facteur validé pour cette session (F06)
      if (!session.mfaVerified) {
        throw session.mfaEnabled
          ? new ApiException(
              HttpStatus.FORBIDDEN,
              'Second facteur à valider pour cette session',
              'mfa_required',
            )
          : new ApiException(
              HttpStatus.FORBIDDEN,
              'Second facteur à activer pour accéder à l’administration',
              'mfa_setup_required',
            );
      }
      return true;
    }
    if (
      this.reflector.getAllAndOverride<boolean>(AUTHENTICATED_ONLY_KEY, targets)
    )
      return true;
    // Permission d'organisation : vérifiée ensuite par OrganizationAccessGuard (posée par le même décorateur)
    if (
      this.reflector.getAllAndOverride<unknown>(
        REQUIRED_ORGANIZATION_PERMISSION_KEY,
        targets,
      )
    )
      return true;

    this.logger.error(
      `Route sans déclaration d'accès : ${context.getClass().name}.${context.getHandler().name} ` +
        '(ajouter @Public(), @AuthenticatedOnly() ou @RequirePermission(...))',
    );
    throw new ApiException(HttpStatus.FORBIDDEN, 'Accès interdit', 'forbidden');
  }
}
