import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { Page, Paginated } from '../../core/pagination/pagination.js';
import type { Prisma, User } from '../../generated/prisma/client.js';

export interface NewUser {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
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
        firstName: data.firstName.trim(),
        lastName: data.lastName.trim(),
        phone: data.phone?.trim() || null,
      },
    });
  }

  updateProfile(id: string, changes: ProfileChanges): Promise<User> {
    return this.prisma.client.user.update({
      where: { id },
      data: {
        firstName: changes.firstName?.trim(),
        lastName: changes.lastName?.trim(),
        phone:
          changes.phone === undefined
            ? undefined
            : changes.phone?.trim() || null,
      },
    });
  }

  async updatePasswordHash(
    id: string,
    passwordHash: string,
    tx: Tx,
  ): Promise<void> {
    await tx.user.update({ where: { id }, data: { passwordHash } });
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
}
