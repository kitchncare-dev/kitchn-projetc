import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { GoogleAuth } from 'google-auth-library';
import { PrismaClient } from '../../generated/prisma/client.js';
import { RlsPool } from './rls-pool.js';
import {
  buildPoolConfig,
  CLOUD_SQL_LOGIN_SCOPE,
  DB_SCHEMA,
  iamUserFromEmail,
  type IamCredentials,
} from './database-config.js';

/** Identifiants IAM du compte de service de Cloud Run (aucun mot de passe stocké). */
function googleIamCredentials(): IamCredentials {
  const auth = new GoogleAuth({ scopes: [CLOUD_SQL_LOGIN_SCOPE] });
  return {
    user: async () => {
      const { client_email } = await auth.getCredentials();
      if (!client_email)
        throw new Error('Compte de service introuvable pour la connexion IAM.');
      return iamUserFromEmail(client_email);
    },
    token: async () => {
      const token = await auth.getAccessToken();
      if (!token)
        throw new Error('Jeton IAM indisponible pour la connexion à la base.');
      return token;
    },
  };
}

/** Crée le client Prisma de l'API (adaptateur pg, schéma « app »). La connexion est ouverte à la première requête. */
export async function createPrismaClient(
  env: NodeJS.ProcessEnv = process.env,
): Promise<PrismaClient> {
  const poolConfig = await buildPoolConfig(env, googleIamCredentials());
  return new PrismaClient({
    // Pool qui pose l'utilisateur de la requête sur chaque connexion (Row-Level Security, ADR 0007)
    adapter: new PrismaPg(new RlsPool(poolConfig), { schema: DB_SCHEMA }),
  });
}

/**
 * Accès à la base pour les services des modules. Seuls les services utilisent Prisma
 * (jamais les contrôleurs) ; SQL brut uniquement par $queryRaw en gabarit.
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);

  constructor(readonly client: PrismaClient) {}

  onModuleInit(): void {
    if (process.env.NODE_ENV === 'test') return;
    // Vérification non bloquante au démarrage : /health ne dépend pas de la base.
    this.client.$queryRaw`SELECT 1`
      .then(() => this.logger.log('Connexion à la base : OK'))
      .catch((error: unknown) =>
        this.logger.error(
          `Connexion à la base impossible : ${error instanceof Error ? error.message : String(error)}`,
        ),
      );
  }

  async onModuleDestroy(): Promise<void> {
    await this.client.$disconnect();
  }
}
