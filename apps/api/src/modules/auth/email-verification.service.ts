import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import { MailQueue } from '../mail/mail-queue.js';
import { emailVerificationEmail } from '../mail/mail-templates.js';
import { MailSettings } from '../mail/mail.module.js';
import { UsersService } from '../users/users.service.js';
import { TokenService } from './token.service.js';

/** Durée de validité d'un lien de vérification de l'adresse e-mail. */
export const EMAIL_VERIFICATION_TTL_MS = 48 * 60 * 60 * 1000;

/** Page du front qui reçoit le jeton et appelle /v1/auth/email-verification/confirm. */
export const EMAIL_VERIFICATION_PATH = '/verify-email';

const INVALID_VERIFICATION_TOKEN = () =>
  new ApiException(
    HttpStatus.BAD_REQUEST,
    'Lien de vérification invalide ou expiré',
    'invalid_verification_token',
  );

/**
 * Vérification de l'adresse e-mail (F02, envoi F12) : jeton aléatoire à usage unique, valable 48 heures,
 * stocké sous forme d'empreinte avec l'adresse visée. Seul module qui écrit dans email_verification_tokens.
 * Le jeton n'apparaît que dans l'e-mail, jamais dans un journal.
 */
@Injectable()
export class EmailVerificationService {
  private readonly logger = new Logger('EmailVerification');

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly tokens: TokenService,
    private readonly mailQueue: MailQueue,
    private readonly mailSettings: MailSettings,
  ) {}

  /** Envoie un nouveau lien ; les liens précédents deviennent caducs. */
  async request(userId: string): Promise<void> {
    const user = await this.users.getById(userId);
    if (user.emailVerifiedAt) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Cette adresse e-mail est déjà vérifiée',
        'email_already_verified',
      );
    }
    const token = this.tokens.generateOpaqueToken();
    const now = new Date();
    await this.prisma.client.$transaction(async (tx) => {
      await tx.emailVerificationToken.updateMany({
        where: { userId: user.id, usedAt: null },
        data: { usedAt: now },
      });
      await tx.emailVerificationToken.create({
        data: {
          userId: user.id,
          email: user.email,
          tokenHash: this.tokens.hashOpaqueToken(token),
          expiresAt: new Date(now.getTime() + EMAIL_VERIFICATION_TTL_MS),
        },
      });
    });
    await this.mailQueue.enqueue(
      emailVerificationEmail({
        to: user.email,
        firstName: user.firstName,
        url: this.mailSettings.link(EMAIL_VERIFICATION_PATH, { token }),
        validHours: EMAIL_VERIFICATION_TTL_MS / 3_600_000,
      }),
    );
  }

  /** Envoi automatique après l'inscription : un échec d'envoi ne fait pas échouer l'inscription. */
  async requestAfterRegistration(userId: string): Promise<void> {
    try {
      await this.request(userId);
    } catch (error) {
      this.logger.error(
        `Lien de vérification non envoyé (utilisateur ${userId}) : ${error instanceof Error ? error.message : 'erreur inconnue'}`,
      );
    }
  }

  /** Consomme le jeton et marque l'adresse comme vérifiée (si elle est toujours celle du compte). */
  async confirm(token: string): Promise<void> {
    const now = new Date();
    const verification =
      await this.prisma.client.emailVerificationToken.findUnique({
        where: { tokenHash: this.tokens.hashOpaqueToken(token) },
        include: { user: true },
      });
    if (
      !verification ||
      verification.usedAt ||
      verification.expiresAt <= now ||
      verification.user.status !== 'ACTIVE' ||
      verification.user.email.toLowerCase() !== verification.email.toLowerCase()
    )
      throw INVALID_VERIFICATION_TOKEN();

    await this.prisma.client.$transaction(async (tx) => {
      // Consommation conditionnelle : deux confirmations simultanées n'en valident qu'une
      const { count } = await tx.emailVerificationToken.updateMany({
        where: { id: verification.id, usedAt: null },
        data: { usedAt: now },
      });
      if (count !== 1) throw INVALID_VERIFICATION_TOKEN();
      await this.users.markEmailVerified(
        verification.userId,
        verification.email,
        tx,
      );
    });
  }
}
