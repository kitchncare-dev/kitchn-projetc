import { Injectable } from '@nestjs/common';
import { ThrottlerGuard } from '@nestjs/throttler';
import type { AuthenticatedRequest } from '../../core/auth/auth-context.js';

/**
 * Limitation des tentatives sur les routes sensibles, par compte visé (adresse e-mail) ou par utilisateur connecté.
 * Pas de limitation par adresse IP : derrière le BFF, toutes les requêtes viennent du serveur Next.js
 * (à revoir quand le BFF transmettra l'adresse du client). Compteurs en mémoire, par instance (Redis plus tard).
 */
@Injectable()
export class AuthThrottlerGuard extends ThrottlerGuard {
  protected override getTracker(
    request: Record<string, unknown>,
  ): Promise<string> {
    const req = request as unknown as AuthenticatedRequest;
    const body = (req.body ?? {}) as { email?: unknown };
    if (typeof body.email === 'string')
      return Promise.resolve(`email:${body.email.trim().toLowerCase()}`);
    if (req.auth) return Promise.resolve(`user:${req.auth.userId}`);
    return Promise.resolve(`ip:${req.ip ?? 'inconnue'}`);
  }
}
