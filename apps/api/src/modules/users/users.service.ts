import { HttpStatus, Injectable } from '@nestjs/common';
import { PrismaService } from '../../core/database/prisma.service.js';
import type { Tx } from '../../core/database/transaction.js';
import { ApiException } from '../../core/errors/api-exceptions.js';
import type { User } from '../../generated/prisma/client.js';

export interface NewUser {
  email: string;
  passwordHash: string;
  firstName: string;
  lastName: string;
  phone?: string | null;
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
}
