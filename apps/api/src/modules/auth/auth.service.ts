import { HttpStatus, Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import {
  ApiException,
  UNIQUE_VIOLATION,
} from '../../core/errors/api-exceptions.js';
import {
  Prisma,
  type AuthSession,
  type User,
} from '../../generated/prisma/client.js';
import { AuditAction, AuditResource } from '../audit/audit-actions.js';
import { AuditService } from '../audit/audit.service.js';
import { LegalService } from '../legal/legal.service.js';
import { PermissionsService } from '../permissions/permissions.service.js';
import { UserDto } from '../users/dto/user.dto.js';
import { UsersService } from '../users/users.service.js';
import {
  ACCESS_TOKEN_TTL_SECONDS,
  REFRESH_REUSE_GRACE_MS,
  SESSION_ABSOLUTE_TTL_MS,
  SESSION_IDLE_TTL_MS,
} from './auth-config.js';
import type {
  AuthResponseDto,
  SessionDto,
  TokensDto,
} from './dto/auth-response.dto.js';
import type { DeviceDto } from './dto/device.dto.js';
import type { RegisterDto } from './dto/register.dto.js';
import { PasswordService } from './password.service.js';
import { TokenService } from './token.service.js';

/** Informations sur le client, relevées par le contrôleur. */
export interface ClientInfo {
  userAgent: string | null;
}

const INVALID_CREDENTIALS = () =>
  new ApiException(
    HttpStatus.UNAUTHORIZED,
    'Adresse e-mail ou mot de passe incorrect',
    'invalid_credentials',
  );
const INVALID_REFRESH_TOKEN = () =>
  new ApiException(
    HttpStatus.UNAUTHORIZED,
    'Session expirée ou invalide',
    'invalid_refresh_token',
  );
const ACCOUNT_SUSPENDED = () =>
  new ApiException(
    HttpStatus.FORBIDDEN,
    'Ce compte est suspendu',
    'account_suspended',
  );

/**
 * Comptes et sessions (F02, ADR 0004). Seul module qui écrit dans auth_sessions ;
 * passe par UsersService pour users et par LegalService pour les acceptations.
 */
@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly users: UsersService,
    private readonly legal: LegalService,
    private readonly passwords: PasswordService,
    private readonly tokens: TokenService,
    private readonly permissions: PermissionsService,
    private readonly audit: AuditService,
  ) {}

  async register(
    input: RegisterDto,
    client: ClientInfo,
  ): Promise<AuthResponseDto> {
    const passwordHash = await this.passwords.hash(input.password);
    try {
      return await this.prisma.client.$transaction(async (tx) => {
        await this.legal.assertAcceptsCurrent(
          input.accepted_legal_document_ids,
          tx,
        );
        const user = await this.users.create(
          {
            email: input.email,
            passwordHash,
            firstName: input.first_name,
            lastName: input.last_name,
            phone: input.phone,
          },
          tx,
        );
        await this.legal.recordAcceptances(
          user.id,
          input.accepted_legal_document_ids,
          tx,
        );
        const tokens = await this.openSession(user, input.device, client, tx);
        return Object.assign({}, tokens, { user: UserDto.from(user) });
      });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === UNIQUE_VIOLATION
      ) {
        throw new ApiException(
          HttpStatus.CONFLICT,
          'Un compte existe déjà avec cette adresse e-mail',
          'email_taken',
        );
      }
      throw error;
    }
  }

  async login(
    email: string,
    password: string,
    device: DeviceDto | undefined,
    client: ClientInfo,
  ): Promise<AuthResponseDto> {
    const user = await this.users.findByEmail(email);
    const valid = await this.passwords.verify(
      user?.passwordHash ?? null,
      password,
    );
    if (!user) throw INVALID_CREDENTIALS();
    // Échecs sur un compte existant : audités (une adresse inconnue n'est pas journalisée)
    if (!valid || user.status !== 'ACTIVE') {
      await this.audit.record({
        action: AuditAction.LoginFailed,
        resourceType: AuditResource.User,
        resourceId: user.id,
        actorUserId: null,
        after: { reason: valid ? 'account_suspended' : 'invalid_password' },
      });
      throw valid ? ACCOUNT_SUSPENDED() : INVALID_CREDENTIALS();
    }
    const tokens = await this.prisma.client.$transaction((tx) =>
      this.openSession(user, device, client, tx),
    );
    // Connexion d'un compte ayant un rôle plateforme : auditée
    const { roles } = await this.permissions.getEffectiveForUser(user.id);
    if (roles.length > 0) {
      await this.audit.record({
        action: AuditAction.AdminLogin,
        resourceType: AuditResource.User,
        resourceId: user.id,
        actorUserId: user.id,
        after: { roles, device_type: device?.type ?? null },
      });
    }
    return Object.assign({}, tokens, { user: UserDto.from(user) });
  }

  /**
   * Rotation du refresh token. Un jeton déjà remplacé et présenté à nouveau signale un vol probable :
   * toute la session (famille) est révoquée, sauf dans les `REFRESH_REUSE_GRACE_MS` qui suivent son
   * remplacement (requêtes simultanées) : la session reçoit alors un jeton de plus, sans être fermée.
   */
  async refresh(refreshToken: string, client: ClientInfo): Promise<TokensDto> {
    const now = new Date();
    const current = await this.prisma.client.authSession.findUnique({
      where: { refreshTokenHash: this.tokens.hashRefreshToken(refreshToken) },
      include: { user: true },
    });
    if (!current) throw INVALID_REFRESH_TOKEN();
    const concurrent =
      current.rotatedAt !== null &&
      now.getTime() - current.rotatedAt.getTime() <= REFRESH_REUSE_GRACE_MS;
    if (current.rotatedAt && !concurrent) {
      await this.revokeFamily(current.tokenFamilyId, 'reuse_detected');
      throw new ApiException(
        HttpStatus.UNAUTHORIZED,
        'Session révoquée par mesure de sécurité',
        'refresh_token_reused',
      );
    }
    if (
      current.revokedAt ||
      current.expiresAt <= now ||
      current.absoluteExpiresAt <= now
    ) {
      throw INVALID_REFRESH_TOKEN();
    }
    if (current.user.status !== 'ACTIVE') {
      await this.revokeFamily(current.tokenFamilyId, 'account_suspended');
      throw ACCOUNT_SUSPENDED();
    }
    if (concurrent) {
      // Jeton remplacé il y a quelques secondes, session toujours ouverte (une déconnexion ou une
      // révocation l'aurait marqué) : nouveau jeton dans la même session ; celui que le client ne garde
      // pas expire seul.
      return this.prisma.client.$transaction((tx) =>
        this.issueTokens(current.user, current, client, tx),
      );
    }

    return this.prisma.client.$transaction(async (tx) => {
      // Mise à jour conditionnelle : le jeton n'est marqué remplacé qu'une fois. Si une requête simultanée
      // vient de le faire (même jeton, session toujours ouverte), c'est le cas toléré ci-dessus.
      const { count } = await tx.authSession.updateMany({
        where: { id: current.id, rotatedAt: null, revokedAt: null },
        data: { rotatedAt: now },
      });
      if (count !== 1) {
        const latest = await tx.authSession.findUnique({
          where: { id: current.id },
          select: { rotatedAt: true, revokedAt: true },
        });
        const justRotated =
          latest?.rotatedAt &&
          !latest.revokedAt &&
          Date.now() - latest.rotatedAt.getTime() <= REFRESH_REUSE_GRACE_MS;
        if (!justRotated) throw INVALID_REFRESH_TOKEN();
      }
      return this.issueTokens(current.user, current, client, tx);
    });
  }

  async logout(auth: { userId: string; sessionId: string }): Promise<void> {
    await this.revokeFamily(auth.sessionId, 'logout', auth.userId);
  }

  async logoutAll(userId: string): Promise<void> {
    await this.prisma.client.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revocationReason: 'logout_all' },
    });
  }

  async listSessions(auth: {
    userId: string;
    sessionId: string;
  }): Promise<SessionDto[]> {
    const sessions = await this.prisma.client.authSession.findMany({
      where: {
        userId: auth.userId,
        revokedAt: null,
        rotatedAt: null,
        expiresAt: { gt: new Date() },
      },
      orderBy: { lastUsedAt: 'desc' },
    });
    // Une session peut avoir deux jetons vivants après des renouvellements simultanés : une ligne par session.
    const latest = new Map<string, (typeof sessions)[number]>();
    for (const session of sessions) {
      if (!latest.has(session.tokenFamilyId))
        latest.set(session.tokenFamilyId, session);
    }
    return [...latest.values()].map((session) => ({
      id: session.tokenFamilyId,
      device_name: session.deviceName,
      device_type: session.deviceType,
      user_agent: session.userAgent,
      started_at: session.sessionStartedAt.toISOString(),
      last_used_at: session.lastUsedAt.toISOString(),
      expires_at: session.expiresAt.toISOString(),
      current: session.tokenFamilyId === auth.sessionId,
    }));
  }

  /**
   * Ferme toutes les sessions d'un compte (suspension par l'administration ; retrait d'une équipe technicienne ou
   * nouveau mot de passe provisoire, R14) ; renvoie le nombre de jetons révoqués.
   */
  async revokeAllSessions(
    userId: string,
    reason: 'account_suspended' | 'left_team' | 'temporary_password_reset',
    tx: Tx,
  ): Promise<number> {
    const { count } = await tx.authSession.updateMany({
      where: { userId, revokedAt: null },
      data: { revokedAt: new Date(), revocationReason: reason },
    });
    return count;
  }

  /**
   * Dernière activité de chaque compte (back-office) : dernier usage d'une de ses sessions, ouverte ou fermée
   * (connexion ou renouvellement du jeton). Absent si le compte ne s'est jamais connecté.
   */
  async lastActivityOf(userIds: string[]): Promise<Map<string, Date>> {
    if (userIds.length === 0) return new Map();
    const rows = await this.prisma.client.authSession.groupBy({
      by: ['userId'],
      where: { userId: { in: userIds } },
      _max: { lastUsedAt: true },
    });
    const result = new Map<string, Date>();
    for (const row of rows) {
      if (row._max.lastUsedAt) result.set(row.userId, row._max.lastUsedAt);
    }
    return result;
  }

  /** Sessions ouvertes d'un compte (back-office). */
  async listOpenSessions(userId: string): Promise<SessionDto[]> {
    return this.listSessions({ userId, sessionId: '' });
  }

  async revokeSession(userId: string, sessionId: string): Promise<void> {
    const count = await this.revokeFamily(sessionId, 'revoked_by_user', userId);
    if (count === 0) {
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Session introuvable',
        'session_not_found',
      );
    }
  }

  /** Change le mot de passe et ferme toutes les autres sessions de l'utilisateur. */
  async changePassword(
    auth: { userId: string; sessionId: string },
    currentPassword: string,
    newPassword: string,
  ): Promise<void> {
    const user = await this.users.getById(auth.userId);
    if (!(await this.passwords.verify(user.passwordHash, currentPassword))) {
      throw new ApiException(
        HttpStatus.UNPROCESSABLE_ENTITY,
        'Mot de passe actuel incorrect',
        'invalid_current_password',
      );
    }
    const passwordHash = await this.passwords.hash(newPassword);
    await this.prisma.client.$transaction(async (tx) => {
      await this.users.updatePasswordHash(user.id, passwordHash, tx);
      await tx.authSession.updateMany({
        where: {
          userId: user.id,
          revokedAt: null,
          tokenFamilyId: { not: auth.sessionId },
        },
        data: { revokedAt: new Date(), revocationReason: 'password_changed' },
      });
    });
  }

  /**
   * Vérifie qu'une session est toujours active et que son utilisateur n'est pas suspendu.
   * Appelé par la garde à chaque requête authentifiée : une révocation ou une suspension prend effet immédiatement.
   * Renvoie aussi l'état du second facteur (activé sur le compte, validé pour cette session) ; null si la session
   * est fermée ou expirée, ou si le compte est suspendu.
   */
  async getActiveSession(
    userId: string,
    sessionId: string,
  ): Promise<{
    mfaEnabled: boolean;
    mfaVerified: boolean;
    mustChangePassword: boolean;
  } | null> {
    const session = await this.prisma.client.authSession.findFirst({
      where: {
        tokenFamilyId: sessionId,
        userId,
        revokedAt: null,
        rotatedAt: null,
        absoluteExpiresAt: { gt: new Date() },
        user: { status: 'ACTIVE' },
      },
      select: {
        mfaVerifiedAt: true,
        user: { select: { mfaEnabledAt: true, mustChangePassword: true } },
      },
    });
    if (!session) return null;
    return {
      mfaEnabled: session.user.mfaEnabledAt !== null,
      mfaVerified: session.mfaVerifiedAt !== null,
      mustChangePassword: session.user.mustChangePassword,
    };
  }

  /** Marque la session courante comme ayant validé le second facteur. */
  async markSessionMfaVerified(
    userId: string,
    sessionId: string,
    tx: Tx,
  ): Promise<void> {
    await tx.authSession.updateMany({
      where: { tokenFamilyId: sessionId, userId, revokedAt: null },
      data: { mfaVerifiedAt: new Date() },
    });
  }

  /** Ferme les autres sessions d'un compte (après usage de la phrase de secours). */
  async revokeOtherSessions(
    userId: string,
    keepSessionId: string,
    reason: 'mfa_recovered',
    tx: Tx,
  ): Promise<void> {
    await tx.authSession.updateMany({
      where: { userId, revokedAt: null, tokenFamilyId: { not: keepSessionId } },
      data: { revokedAt: new Date(), revocationReason: reason },
    });
  }

  private openSession(
    user: User,
    device: DeviceDto | undefined,
    client: ClientInfo,
    tx: Tx,
  ): Promise<TokensDto> {
    const now = new Date();
    return this.issueTokens(
      user,
      {
        tokenFamilyId: randomUUID(),
        sessionStartedAt: now,
        absoluteExpiresAt: new Date(now.getTime() + SESSION_ABSOLUTE_TTL_MS),
        deviceName: device?.name ?? null,
        deviceType: device?.type ?? 'WEB',
        mfaVerifiedAt: null,
      },
      client,
      tx,
    );
  }

  /** Crée la ligne du nouveau refresh token de la famille et signe l'access token correspondant. */
  private async issueTokens(
    user: User,
    family: Pick<
      AuthSession,
      | 'tokenFamilyId'
      | 'sessionStartedAt'
      | 'absoluteExpiresAt'
      | 'deviceName'
      | 'deviceType'
      | 'mfaVerifiedAt'
    >,
    client: ClientInfo,
    tx: Tx,
  ): Promise<TokensDto> {
    const now = new Date();
    const refreshToken = this.tokens.generateRefreshToken();
    const idleExpiry = new Date(now.getTime() + SESSION_IDLE_TTL_MS);
    await tx.authSession.create({
      data: {
        userId: user.id,
        tokenFamilyId: family.tokenFamilyId,
        refreshTokenHash: this.tokens.hashRefreshToken(refreshToken),
        deviceName: family.deviceName,
        deviceType: family.deviceType,
        mfaVerifiedAt: family.mfaVerifiedAt,
        userAgent: client.userAgent,
        sessionStartedAt: family.sessionStartedAt,
        absoluteExpiresAt: family.absoluteExpiresAt,
        expiresAt:
          idleExpiry < family.absoluteExpiresAt
            ? idleExpiry
            : family.absoluteExpiresAt,
        lastUsedAt: now,
      },
    });
    const accessToken = await this.tokens.signAccessToken({
      sub: user.id,
      sid: family.tokenFamilyId,
    });
    return {
      access_token: accessToken,
      refresh_token: refreshToken,
      token_type: 'Bearer',
      expires_in: ACCESS_TOKEN_TTL_SECONDS,
      session_id: family.tokenFamilyId,
    };
  }

  /** Révoque toutes les lignes actives d'une session ; renvoie le nombre de lignes révoquées. */
  private async revokeFamily(
    tokenFamilyId: string,
    reason: string,
    userId?: string,
  ): Promise<number> {
    const { count } = await this.prisma.client.authSession.updateMany({
      where: { tokenFamilyId, revokedAt: null, ...(userId ? { userId } : {}) },
      data: { revokedAt: new Date(), revocationReason: reason },
    });
    return count;
  }
}
