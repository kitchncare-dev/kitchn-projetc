// Migrations de la base, lancées par le Cloud Run Job « my-api-migrate » (même image que l'API).
// 1. construit l'adresse de la base pour l'utilisateur propriétaire « app » (si DATABASE_URL est absente) ;
// 2. applique les migrations Prisma (prisma migrate deploy) ;
// 3. rattache l'utilisateur IAM de l'API au rôle app_runtime (ADR 0006).
//
// Variables : DATABASE_URL (local, CI) ou DB_HOST (IP privée), DB_PASSWORD, DB_USER et DB_NAME (défaut « app »),
// DB_PORT (défaut 5432).
// Optionnelle : DB_RUNTIME_USER (nom de l'utilisateur IAM). Sinon, déduit du compte de service du Job
// (le Job et l'API utilisent le même compte sa-app-runtime).
import { spawnSync } from 'node:child_process';
import pg from 'pg';

const SCHEMA = 'app';

function databaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const host = process.env.DB_HOST;
  if (!host)
    throw new Error(
      'DB_HOST (ou DATABASE_URL) doit être défini pour lancer les migrations.',
    );
  const url = new URL('postgresql://localhost');
  url.hostname = host;
  url.port = process.env.DB_PORT ?? '5432';
  url.username = process.env.DB_USER ?? 'app';
  url.password = process.env.DB_PASSWORD ?? '';
  url.pathname = `/${process.env.DB_NAME ?? 'app'}`;
  url.searchParams.set('schema', SCHEMA);
  // Cloud SQL impose TLS (ssl_mode ENCRYPTED_ONLY) ; connexion sur le réseau privé.
  url.searchParams.set('sslmode', 'require');
  return url.toString();
}

async function runtimeUser() {
  if (process.env.DB_RUNTIME_USER) return process.env.DB_RUNTIME_USER;
  try {
    const res = await fetch(
      'http://metadata.google.internal/computeMetadata/v1/instance/service-accounts/default/email',
      {
        headers: { 'Metadata-Flavor': 'Google' },
        signal: AbortSignal.timeout(2000),
      },
    );
    if (!res.ok) return null;
    return (await res.text()).trim().replace(/\.gserviceaccount\.com$/, '');
  } catch {
    return null; // hors de Google Cloud (local, CI)
  }
}

async function grantRuntimeRole(url) {
  const user = await runtimeUser();
  if (!user) {
    console.log(
      "Hors de Google Cloud : rattachement de l'utilisateur IAM ignoré.",
    );
    return;
  }
  const parsed = new URL(url);
  const client = new pg.Client({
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
  await client.connect();
  try {
    const { rowCount } = await client.query(
      'SELECT 1 FROM pg_roles WHERE rolname = $1',
      [user],
    );
    if (!rowCount)
      throw new Error(
        `Utilisateur IAM introuvable dans la base : ${user} (créé par Terraform).`,
      );
    // Un nom de rôle ne peut pas être passé en paramètre : il est échappé par la base (quote_ident).
    const { rows } = await client.query('SELECT quote_ident($1) AS ident', [
      user,
    ]);
    await client.query(`GRANT app_runtime TO ${rows[0].ident}`);
    console.log(`Utilisateur IAM rattaché au rôle app_runtime : ${user}`);
  } finally {
    await client.end();
  }
}

const url = databaseUrl();
const result = spawnSync(
  'npx',
  ['--no-install', 'prisma', 'migrate', 'deploy'],
  {
    stdio: 'inherit',
    env: { ...process.env, DATABASE_URL: url },
  },
);
if (result.status !== 0) {
  console.error('Échec de prisma migrate deploy.');
  process.exit(result.status ?? 1);
}
await grantRuntimeRole(url);
