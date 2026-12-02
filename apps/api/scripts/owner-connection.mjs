// Connexion de l'utilisateur propriétaire « app » (Job my-api-migrate), partagée par les scripts d'exploitation.
// Variables : DATABASE_URL (local, CI) ou DB_HOST (IP privée), DB_PASSWORD, DB_USER et DB_NAME (défaut « app »),
// DB_PORT (défaut 5432).
import pg from 'pg';

export const SCHEMA = 'app';

/** Adresse de la base pour l'utilisateur propriétaire (format Prisma : paramètre schema). */
export function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const host = process.env.DB_HOST;
  if (!host) throw new Error('DB_HOST (ou DATABASE_URL) doit être défini.');
  const url = new URL('postgresql://localhost');
  url.hostname = host;
  url.port = process.env.DB_PORT ?? '5432';
  url.username = process.env.DB_USER ?? 'app';
  url.password = process.env.DB_PASSWORD ?? '';
  url.pathname = `/${process.env.DB_NAME ?? 'app'}`;
  url.searchParams.set('schema', SCHEMA);
  // Cloud SQL impose TLS (ssl_mode ENCRYPTED_ONLY) ; connexion sur le réseau privé.
  url.searchParams.set('sslmode', 'require');
  // Délai de connexion de Prisma (5 s par défaut) allongé pour le premier accès réseau.
  url.searchParams.set('connect_timeout', '20');
  return url.toString();
}

/** Client pg pour la même adresse (sans le paramètre schema, propre à Prisma). */
export function ownerClient(url = databaseUrl()) {
  const parsed = new URL(url);
  return new pg.Client({
    host: parsed.hostname,
    port: Number(parsed.port || 5432),
    user: decodeURIComponent(parsed.username),
    password: decodeURIComponent(parsed.password),
    database: parsed.pathname.slice(1),
    // Réseau privé + TLS imposé par Cloud SQL ; le certificat du serveur n'est pas vérifié.
    ssl:
      parsed.searchParams.get('sslmode') === 'require'
        ? { rejectUnauthorized: false }
        : undefined,
  });
}
