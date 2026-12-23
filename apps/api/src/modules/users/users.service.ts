import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import type { Prisma, User } from '../../generated/prisma/client.js';
import { normalizePersonName } from './person-name.js';

export interface NewUser {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
  /** Mot de passe provisoire (compte créé par une société) : à changer à la première connexion */
  mustChangePassword?: boolean;
}

export interface UserSearch {
  /** Recherche dans l'adresse e-mail, le prénom et le nom (sans tenir compte de la casse) */
  q?: string;
  status?: User['status'];
}

export interface ProfileChanges {
  firstName?: string;
  lastName?: string;
  phone?: string | null;
}

/** Seul module autorisé à écrire dans la table users. */
@Injectable()
export class UsersService {
  constructor(private readonly prisma: PrismaService) {}

  /** Adresse e-mail normalisée (la colonne est en citext, la casse est conservée à l'affichage). */
  static normalizeEmail(email: string): string {
    return email.trim();
  }

  findByEmail(email: string): Promise<User | null> {
    return this.prisma.client.user.findUnique({
      where: { email: UsersService.normalizeEmail(email) },
    });
  }

  async getById(id: string, tx?: Tx): Promise<User> {
    const user = await (tx ?? this.prisma.client).user.findUnique({
      where: { id },
    });
    if (!user)
      throw new ApiException(
        HttpStatus.NOT_FOUND,
        'Utilisateur introuvable',
        'user_not_found',
      );
    return user;
  }

  create(data: NewUser, tx: Tx): Promise<User> {
    return tx.user.create({
      data: {
        email: UsersService.normalizeEmail(data.email),
        passwordHash: data.passwordHash,
        firstName: normalizePersonName(data.firstName),
        lastName: normalizePersonName(data.lastName),
        phone: data.phone?.trim() || null,
        mustChangePassword: data.mustChangePassword ?? false,
      },
    });
  }

  updateProfile(id: string, changes: ProfileChanges): Promise<User> {
    return this.prisma.client.user.update({
      where: { id },
      data: {
        firstName:
          changes.firstName === undefined
            ? undefined
            : normalizePersonName(changes.firstName),
        lastName:
          changes.lastName === undefined
            ? undefined
            : normalizePersonName(changes.lastName),
        phone:
          changes.phone === undefined
            ? undefined
            : changes.phone?.trim() || null,
      },
    });
  }

  /** Marque l'adresse comme vérifiée, si c'est toujours celle du compte (F12). */
  async markEmailVerified(id: string, email: string, tx: Tx): Promise<boolean> {
    const { count } = await tx.user.updateMany({
      where: {
        id,
        email: UsersService.normalizeEmail(email),
        emailVerifiedAt: null,
      },
      data: { emailVerifiedAt: new Date() },
    });
    return count === 1;
  }

  async updatePasswordHash(
    id: string,
    passwordHash: string,
    tx: Tx,
  ): Promise<void> {
    // Un mot de passe choisi par la personne remplace le mot de passe provisoire
    await tx.user.update({
      where: { id },
      data: { passwordHash, mustChangePassword: false },
    });
  }

  /** Nouveau mot de passe provisoire (équipe technicienne, R14) : il reste à changer à la prochaine connexion. */
  async setTemporaryPassword(
    id: string,
    passwordHash: string,
    tx: Tx,
  ): Promise<void> {
    await tx.user.update({
      where: { id },
      data: { passwordHash, mustChangePassword: true },
    });
  }

  /** Recherche de comptes (back-office), du plus récent au plus ancien. */
  async search(filters: UserSearch, page: Page): Promise<Paginated<User>> {
    const q = filters.q?.trim();
    const where: Prisma.UserWhereInput = {
      status: filters.status,
      OR: q
        ? [
            { email: { contains: q, mode: 'insensitive' } },
            { firstName: { contains: q, mode: 'insensitive' } },
            { lastName: { contains: q, mode: 'insensitive' } },
          ]
        : undefined,
    };
    const [items, total] = await Promise.all([
      this.prisma.client.user.findMany({
        where,
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        ...page,
      }),
      this.prisma.client.user.count({ where }),
    ]);
    return { items, total };
  }

  /**
   * Suspend (motif) ou réactive (null) un compte. Mise à jour conditionnelle : renvoie false si le compte
   * n'était pas dans l'état attendu (déjà suspendu, ou pas suspendu).
   */
  async setSuspension(
    id: string,
    suspension: { reason: string } | null,
    tx: Tx,
  ): Promise<boolean> {
    const { count } = await tx.user.updateMany({
      where: { id, status: suspension ? 'ACTIVE' : 'SUSPENDED' },
      data: suspension
        ? {
            status: 'SUSPENDED',
            suspendedAt: new Date(),
            suspensionReason: suspension.reason,
          }
        : { status: 'ACTIVE', suspendedAt: null, suspensionReason: null },
    });
    return count === 1;
  }

  /** Enregistre un secret TOTP en attente d'activation (refusé si la MFA est déjà active). */
  async setPendingMfaSecret(id: string, encrypted: string): Promise<boolean> {
    const { count } = await this.prisma.client.user.updateMany({
      where: { id, mfaEnabledAt: null },
      data: { mfaSecretEncrypted: encrypted, mfaLastUsedStep: null },
    });
    return count === 1;
  }

  /** Active la MFA au premier code valide, avec l'empreinte de la phrase de secours. */
  async enableMfa(
    id: string,
    step: number,
    recoveryHash: string,
    tx: Tx,
  ): Promise<boolean> {
    const { count } = await tx.user.updateMany({
      where: { id, mfaEnabledAt: null, mfaSecretEncrypted: { not: null } },
      data: {
        mfaEnabledAt: new Date(),
        mfaLastUsedStep: step,
        mfaRecoveryHash: recoveryHash,
      },
    });
    return count === 1;
  }

  /**
   * Consomme un pas TOTP : mise à jour conditionnelle, un code déjà utilisé (ou plus ancien) est refusé,
   * même si deux requêtes arrivent en même temps.
   */
  async consumeMfaStep(id: string, step: number, tx: Tx): Promise<boolean> {
    const { count } = await tx.user.updateMany({
      where: {
        id,
        mfaEnabledAt: { not: null },
        OR: [{ mfaLastUsedStep: null }, { mfaLastUsedStep: { lt: step } }],
      },
      data: { mfaLastUsedStep: step },
    });
    return count === 1;
  }

  /** Désactive la MFA (après usage de la phrase de secours) : un nouvel enrôlement sera exigé. */
  async disableMfa(id: string, tx: Tx): Promise<void> {
    await tx.user.update({
      where: { id },
      data: {
        mfaSecretEncrypted: null,
        mfaEnabledAt: null,
        mfaLastUsedStep: null,
        mfaRecoveryHash: null,
      },
    });
  }
}
