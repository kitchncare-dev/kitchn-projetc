import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { PrismaService } from '../core/database/prisma.service.js';

const DATABASE_UNAVAILABLE = {
  detail: 'Base de données indisponible',
  code: 'database_unavailable',
};

/**
 * Vérifie l'accès de l'API à la base, avec ses droits réels (ADR 0006) :
 * connexion ouverte, utilisateur membre du rôle app_runtime et accès au schéma « app ».
 */
@Injectable()
export class DatabaseHealthService {
  private readonly logger = new Logger(DatabaseHealthService.name);

  constructor(private readonly prisma: PrismaService) {}

  async check(): Promise<{ status: 'OK' }> {
    let rows: { ok: boolean }[];
    try {
      rows = await this.prisma.client.$queryRaw<{ ok: boolean }[]>`
        SELECT pg_has_role(current_user, 'app_runtime', 'MEMBER')
           AND has_schema_privilege('app', 'USAGE') AS ok`;
    } catch (error) {
      this.logger.error(
        `Vérification de la base en échec : ${error instanceof Error ? error.message : String(error)}`,
      );
      throw new ServiceUnavailableException(DATABASE_UNAVAILABLE);
    }
    if (rows[0]?.ok !== true) {
      this.logger.error(
        "Vérification de la base en échec : l'utilisateur n'a pas les droits app_runtime sur le schéma app.",
      );
      throw new ServiceUnavailableException(DATABASE_UNAVAILABLE);
    }
    return { status: 'OK' };
  }
}
