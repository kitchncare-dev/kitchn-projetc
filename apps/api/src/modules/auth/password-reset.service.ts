import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { UsersService } from '../users/users.service.js';
import { PasswordResetNotifier } from './password-reset.notifier.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

/** Durée de validité d'un lien de réinitialisation. */
export const PASSWORD_RESET_TTL_MS = 30 * 60 * 1000;

const INVALID_RESET_TOKEN = () =>
  new ApiException(
    HttpStatus.BAD_REQUEST,
    'Lien de réinitialisation invalide ou expiré',
    'invalid_reset_token',
  );

/**
 * Réinitialisation du mot de passe (F02b) : jeton aléatoire à usage unique, valable 30 minutes,
 * stocké sous forme d'empreinte. Seul module qui écrit dans password_reset_tokens.
 */
@Injectable()
export class PasswordResetService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly notifier: PasswordResetNotifier,
  ) {}

  /**
   * Toujours la même réponse, que le compte existe ou non (pas d'énumération des comptes).
   * Une nouvelle demande rend caducs les jetons précédents.
   */
  async request(email: string): Promise<void> {
    const user = await this.users.findByEmail(email);
    if (!user || user.status !== 'ACTIVE') return;

    const token = this.tokens.generateOpaqueToken();
    const now = new Date();
    const expiresAt = new Date(now.getTime() + PASSWORD_RESET_TTL_MS);
    await this.prisma.client.$transaction(async (tx) => {
      await tx.passwordResetToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });
      await tx.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash: this.tokens.hashOpaqueToken(token),
          expiresAt,
        },
      });
    });
    await this.notifier.send(
      { id: user.id, email: user.email, firstName: user.firstName },
      token,
      expiresAt,
    );
  }

  /** Définit le nouveau mot de passe, consomme le jeton et ferme toutes les sessions du compte. */
  async confirm(token: string, newPassword: string): Promise<void> {
    const now = new Date();
    const resetToken = await this.prisma.client.passwordResetToken.findUnique({
      where: { tokenHash: this.tokens.hashOpaqueToken(token) },
      include: { user: true },
    });
    if (!resetToken || resetToken.usedAt || resetToken.expiresAt <= now)
      throw INVALID_RESET_TOKEN();
    if (resetToken.user.status !== 'ACTIVE') throw INVALID_RESET_TOKEN();

    const passwordHash = await this.passwords.hash(newPassword);
    await this.prisma.client.$transaction(async (tx) => {
      // Consommation conditionnelle : deux confirmations simultanées n'en valident qu'une
      const { count } = await tx.passwordResetToken.updateMany({
        where: { id: resetToken.id, usedAt: null },
        data: { usedAt: now },
      });
      if (count !== 1) throw INVALID_RESET_TOKEN();
      await this.users.updatePasswordHash(resetToken.userId, passwordHash, tx);
      await tx.authSession.updateMany({
        where: { userId: resetToken.userId, revokedAt: null },
        data: { revokedAt: now, revocationReason: 'password_reset' },
      });
    });
  }
}
