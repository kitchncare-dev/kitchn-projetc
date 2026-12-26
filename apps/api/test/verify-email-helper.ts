import type { INestApplication } from '@nestjs/common';
import { PrismaService } from '../src/core/database/prisma.service.js';

/** Marque l'adresse d'un compte de test comme vérifiée (le parcours par lien est testé dans notifications.e2e-spec.ts). */
export async function verifyEmail(
  app: INestApplication,
  email: string,
): Promise<void> {
  await app
    .get(PrismaService)
    .client.user.update({
      where: { email },
      data: { emailVerifiedAt: new Date() },
    });
}
