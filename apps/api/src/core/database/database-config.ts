import type { PoolConfig } from 'pg';

/** Schéma PostgreSQL de l'application (le schéma « public » n'est pas utilisé). */
export const DB_SCHEMA = 'app';

/** Délai maximal d'ouverture d'une connexion : une base injoignable ne bloque pas une requête indéfiniment. */
export const CONNECTION_TIMEOUT_MS = 5000;

/** Portée OAuth demandée pour se connecter à Cloud SQL avec un compte IAM. */
export const CLOUD_SQL_LOGIN_SCOPE =
  'https://www.googleapis.com/auth/sqlservice.login';

export interface IamCredentials {
  /** Nom de l'utilisateur IAM dans la base : e-mail du compte de service sans « .gserviceaccount.com ». */
  user: () => Promise<string>;
  /** Jeton OAuth utilisé comme mot de passe (renouvelé par la bibliothèque Google). */
  token: () => Promise<string>;
}

/**
 * Construit la configuration du pool PostgreSQL de l'API (ADR 0006) :
 * - DATABASE_URL définie (local, CI) : utilisée telle quelle ;
 * - sinon, sur Cloud Run : DB_HOST (IP privée), DB_NAME (défaut « app »), utilisateur IAM sans mot de passe,
 *   jeton OAuth comme mot de passe, TLS obligatoire.
 */
export async function buildPoolConfig(
  env: NodeJS.ProcessEnv,
  iam: IamCredentials,
): Promise<PoolConfig> {
  if (env.DATABASE_URL) {
    return {
      connectionString: stripSchemaParam(env.DATABASE_URL),
      max: 5,
      connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
    };
  }
  if (!env.DB_HOST) {
    throw new Error(
      'DATABASE_URL ou DB_HOST doit être défini pour se connecter à la base.',
    );
  }
  return {
    host: env.DB_HOST,
    port: 5432,
    database: env.DB_NAME ?? 'app',
    user: await iam.user(),
    password: iam.token,
    // TLS imposé par Cloud SQL (ENCRYPTED_ONLY) ; connexion sur le réseau privé du projet.
    ssl: { rejectUnauthorized: false },
    max: 5,
    connectionTimeoutMillis: CONNECTION_TIMEOUT_MS,
  };
}

/** Le paramètre « schema » est propre à Prisma : le pilote pg ne doit pas le recevoir. */
function stripSchemaParam(url: string): string {
  const parsed = new URL(url);
  parsed.searchParams.delete('schema');
  return parsed.toString();
}

/** Nom d'utilisateur IAM d'un compte de service dans Cloud SQL. */
export function iamUserFromEmail(email: string): string {
  return email.replace(/\.gserviceaccount\.com$/, '');
}
