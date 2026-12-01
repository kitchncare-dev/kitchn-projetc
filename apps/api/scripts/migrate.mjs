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
import net from 'node:net';
import { join } from 'node:path';
import pg from 'pg';

const SCHEMA = 'app';
// Le réseau du conteneur (Direct VPC egress) peut ne pas être prêt dès le démarrage :
// on attend que le port de la base réponde, jusqu'à TCP_ATTEMPTS × TCP_DELAY_MS.
const TCP_ATTEMPTS = 12;
const TCP_DELAY_MS = 5000;
const TCP_TIMEOUT_MS = 5000;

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
  // Délai de connexion de Prisma (5 s par défaut) allongé pour le premier accès réseau.
  url.searchParams.set('connect_timeout', '20');
  return url.toString();
}

/** Tente une connexion TCP au port de la base ; résout le message d'erreur, ou null si le port répond. */
function probeTcp(host, port) {
  return new Promise((resolve) => {
    const socket = net.connect({ host, port, timeout: TCP_TIMEOUT_MS });
    socket.once('connect', () => {
      socket.destroy();
      resolve(null);
    });
    socket.once('timeout', () => {
      socket.destroy();
      resolve(`délai de ${TCP_TIMEOUT_MS / 1000} s dépassé`);
    });
    socket.once('error', (error) => {
      socket.destroy();
      resolve(error.code ?? error.message);
    });
  });
}

/** Attend que le port de la base soit joignable ; sinon, arrête le Job avec un diagnostic. */
async function waitForDatabasePort(url) {
  const { hostname, port } = new URL(url);
  const target = `${hostname}:${port || 5432}`;
  for (let attempt = 1; attempt <= TCP_ATTEMPTS; attempt++) {
    const failure = await probeTcp(hostname, Number(port || 5432));
    if (!failure) {
      console.log(`Base joignable sur ${target} (tentative ${attempt}).`);
      return;
    }
    console.log(
      `Base injoignable sur ${target} (tentative ${attempt}/${TCP_ATTEMPTS} : ${failure}).`,
    );
    if (attempt < TCP_ATTEMPTS)
      await new Promise((r) => setTimeout(r, TCP_DELAY_MS));
  }
  console.error(
    `La base reste injoignable sur ${target}. Vérifier : sortie VPC du Job (réseau app-vpc, ` +
      'sous-réseau app-run-subnet), appairage servicenetworking ACTIVE, IP privée de l’instance.',
  );
  process.exit(1);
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
await waitForDatabasePort(url);
// CLI Prisma de l'image, appelée directement (sans npx).
const prismaBin = join(
  import.meta.dirname,
  '..',
  'node_modules',
  '.bin',
  'prisma',
);
const result = spawnSync(prismaBin, ['migrate', 'deploy'], {
  stdio: 'inherit',
  env: { ...process.env, DATABASE_URL: url },
});
if (result.status !== 0) {
  console.error('Échec de prisma migrate deploy.');
  process.exit(result.status ?? 1);
}
await grantRuntimeRole(url);
