import { HttpStatus, Injectable } from '@nestjs/common';
import type { AuthContext } from '../../core/auth/auth-context.js';
import { PrismaService } from '../../core/database/prisma.service.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { User } from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import { UsersService } from '../users/users.service.js';
import { resolveMfaEncryptionKey } from './auth-config.js';
import { AuthService } from './auth.service.js';
import type {
  MfaSetupDto,
  MfaStatusDto,
  MfaVerifyResultDto,
} from './dto/mfa.dto.js';
import { MfaCipher } from './mfa-crypto.js';
import { PasswordService } from './password.service.js';
import {
  base32Encode,
  generateRecoveryPhrase,
  generateTotpSecret,
  normalizeRecoveryPhrase,
  otpauthUrl,
  verifyTotp,
} from './totp.js';

const INVALID_CODE = () =>
  new ApiException(
    HttpStatus.UNPROCESSABLE_ENTITY,
    'Code invalide ou déjà utilisé',
    'invalid_mfa_code',
  );

/**
 * Second facteur TOTP (F06, lot 3), exigé pour les routes d'administration (@RequirePermission).
 * Activation : setup (secret chiffré, en attente) puis premier code valide, qui renvoie la phrase de secours.
 * Ensuite, chaque nouvelle session valide un code. La phrase de secours (usage unique) désactive la MFA
 * et ferme les autres sessions : l'administrateur doit se réenrôler.
 */
@Injectable()
export class MfaService {
  private readonly cipher = new MfaCipher(resolveMfaEncryptionKey());

  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly auth: AuthService,
    private readonly passwords: PasswordService,
    private readonly permissions: PermissionsService,
    private readonly audit: AuditService,
  ) {}

  async status(auth: AuthContext): Promise<MfaStatusDto> {
    const [user, session, effective] = await Promise.all([
      this.users.getById(auth.userId),
      this.auth.getActiveSession(auth.userId, auth.sessionId),
      this.permissions.getEffectiveForUser(auth.userId),
    ]);
    return {
      enabled: user.mfaEnabledAt !== null,
      pending: user.mfaEnabledAt === null && user.mfaSecretEncrypted !== null,
      session_verified: session?.mfaVerified ?? false,
      required: effective.roles.length > 0,
    };
  }

  /** Génère un nouveau secret en attente (remplace un secret en attente précédent). */
  async setup(auth: AuthContext): Promise<MfaSetupDto> {
    const user = await this.users.getById(auth.userId);
    const secret = generateTotpSecret();
    const saved =
      user.mfaEnabledAt === null &&
      (await this.users.setPendingMfaSecret(
        user.id,
        this.cipher.encrypt(secret, user.id),
      ));
    if (!saved) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Le second facteur est déjà activé',
        'mfa_already_enabled',
      );
    }
    const encoded = base32Encode(secret);
    return { secret: encoded, otpauth_url: otpauthUrl(encoded, user.email) };
  }

  /** Valide un code : active la MFA (premier code) ou valide la session en cours. */
  async verify(auth: AuthContext, code: string): Promise<MfaVerifyResultDto> {
    const user = await this.users.getById(auth.userId);
    if (!user.mfaSecretEncrypted) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Aucun second facteur à valider : commencer par l’activation',
        'mfa_not_set_up',
      );
    }
    const step = verifyTotp(this.readSecret(user), code);
    if (step === null) {
      await this.recordFailure(user.id, 'invalid_code');
      throw INVALID_CODE();
    }

    if (user.mfaEnabledAt === null) {
      const phrase = generateRecoveryPhrase();
      const hash = await this.passwords.hash(normalizeRecoveryPhrase(phrase));
      await this.prisma.client.$transaction(async (tx) => {
        if (!(await this.users.enableMfa(user.id, step, hash, tx))) {
          throw new ApiException(
            HttpStatus.CONFLICT,
            'Le second facteur est déjà activé',
            'mfa_already_enabled',
          );
        }
        await this.auth.markSessionMfaVerified(user.id, auth.sessionId, tx);
        await this.audit.record(
          {
            action: AuditAction.MfaEnabled,
            resourceType: AuditResource.User,
            resourceId: user.id,
            actorUserId: user.id,
          },
          tx,
        );
      });
      return { enabled: true, session_verified: true, recovery_phrase: phrase };
    }

    const accepted = await this.prisma.client.$transaction(async (tx) => {
      if (!(await this.users.consumeMfaStep(user.id, step, tx))) return false;
      await this.auth.markSessionMfaVerified(user.id, auth.sessionId, tx);
      return true;
    });
    if (!accepted) {
      await this.recordFailure(user.id, 'code_reused');
      throw INVALID_CODE();
    }
    return { enabled: true, session_verified: true, recovery_phrase: null };
  }

  /**
   * Phrase de secours (téléphone perdu) : désactive la MFA et ferme les autres sessions.
   * La session courante n'est pas validée : l'administrateur doit réactiver un second facteur.
   */
  async recover(auth: AuthContext, phrase: string): Promise<MfaStatusDto> {
    const user = await this.users.getById(auth.userId);
    if (!user.mfaEnabledAt || !user.mfaRecoveryHash) {
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Le second facteur n’est pas activé',
        'mfa_not_enabled',
      );
    }
    if (
      !(await this.passwords.verify(
        user.mfaRecoveryHash,
        normalizeRecoveryPhrase(phrase),
      ))
    ) {
      await this.recordFailure(user.id, 'invalid_recovery_phrase');
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Phrase de secours invalide',
        'invalid_recovery_phrase',
      );
    }
    await this.prisma.client.$transaction(async (tx) => {
      await this.users.disableMfa(user.id, tx);
      await this.auth.revokeOtherSessions(
        user.id,
        auth.sessionId,
        'mfa_recovered',
        tx,
      );
      await this.audit.record(
        {
          action: AuditAction.MfaRecovered,
          resourceType: AuditResource.User,
          resourceId: user.id,
          actorUserId: user.id,
        },
        tx,
      );
    });
    return this.status(auth);
  }

  private readSecret(user: User): Buffer {
    try {
      return this.cipher.decrypt(user.mfaSecretEncrypted ?? '', user.id);
    } catch {
      // Clé MFA_ENCRYPTION_KEY changée, ou donnée altérée : seule la phrase de secours permet de repartir
      throw new ApiException(
        HttpStatus.CONFLICT,
        'Second facteur illisible : utiliser la phrase de secours',
        'mfa_secret_unreadable',
      );
    }
  }

  private recordFailure(userId: string, reason: string): Promise<void> {
    return this.audit.record({
      action: AuditAction.MfaFailed,
      resourceType: AuditResource.User,
      resourceId: userId,
      actorUserId: userId,
      after: { reason },
    });
  }
}
