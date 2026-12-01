import { createParamDecorator, ExecutionContext } from '@nestjs/common';
import type { Request } from 'express';

/** Identité de l'appelant, posée par la garde d'authentification après vérification du jeton et de la session. */
export interface AuthContext {
  userId: string;
  /** Identifiant de la session (famille de refresh tokens). */
  sessionId: string;
}

export type AuthenticatedRequest = Request & { auth?: AuthContext };

/** Injecte le contexte d'authentification dans un contrôleur : `@CurrentAuth() auth: AuthContext`. */
export const CurrentAuth = createParamDecorator(
  (_data: unknown, ctx: ExecutionContext): AuthContext => {
    const request = ctx.switchToHttp().getRequest<AuthenticatedRequest>();
    if (!request.auth) {
      // Ne doit jamais arriver : la garde globale refuse toute route non publique sans authentification.
      throw new Error('CurrentAuth utilisé sur une route publique.');
    }
    return request.auth;
  },
);
