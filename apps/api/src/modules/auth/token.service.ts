import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { createHash, randomBytes } from 'node:crypto';
import { ACCESS_TOKEN_TTL_SECONDS } from './auth-config.js';

export interface AccessTokenPayload {
  /** Identifiant de l'utilisateur. */
  sub: string;
  /** Identifiant de la session (famille de refresh tokens). */
  sid: string;
}

/** Jetons de session (ADR 0004) : access token JWT court, refresh token opaque dont seule l'empreinte est stockée. */
@Injectable()
export class TokenService {
  constructor(private readonly jwt: JwtService) {}

  signAccessToken(payload: AccessTokenPayload): Promise<string> {
    return this.jwt.signAsync(
      { sub: payload.sub, sid: payload.sid },
      { expiresIn: ACCESS_TOKEN_TTL_SECONDS },
    );
  }

  /** Vérifie la signature et l'expiration ; lève une erreur sinon. */
  async verifyAccessToken(token: string): Promise<AccessTokenPayload> {
    const payload =
      await this.jwt.verifyAsync<Partial<AccessTokenPayload>>(token);
    if (typeof payload.sub !== 'string' || typeof payload.sid !== 'string') {
      throw new Error('Jeton incomplet');
    }
    return { sub: payload.sub, sid: payload.sid };
  }

  /** Jeton opaque : 32 octets aléatoires (refresh token, réinitialisation du mot de passe…). */
  generateOpaqueToken(): string {
    return randomBytes(32).toString('base64url');
  }

  /** Empreinte stockée en base (le jeton est aléatoire et long : un hachage rapide suffit). */
  hashOpaqueToken(token: string): string {
    return createHash('sha256').update(token).digest('hex');
  }

  generateRefreshToken(): string {
    return this.generateOpaqueToken();
  }

  hashRefreshToken(token: string): string {
    return this.hashOpaqueToken(token);
  }
}
