import { execFileSync, spawnSync } from 'node:child_process';
import pg from 'pg';
import { E2E_RUNTIME_ROLE } from './runtime-url.js';

/**
 * Avant les tests e2e, si DATABASE_URL est définie (base de test uniquement) :
 * 1. applique toutes les migrations ;
 * 2. vérifie que la base migrée correspond exactement à prisma/schema.prisma : une migration écrite à la main
 *    qui oublie une colonne, ou un schéma modifié sans migration, fait échouer les tests ;
 * 3. crée le rôle e2e_runtime (membre de app_runtime), avec lequel l'API de test se connecte.
 */
export default async function setup(): Promise<void> {
  if (!process.env.DATABASE_URL) {
    console.warn(
      'DATABASE_URL absente : les tests e2e de la base sont ignorés.',
    );
    return;
  }
  execFileSync('npx', ['--no-install', 'prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
  });

  const diff = spawnSync(
    'npx',
    [
      '--no-install',
      'prisma',
      'migrate',
      'diff',
      '--from-config-datasource',
      '--to-schema',
      'prisma/schema.prisma',
      '--exit-code',
    ],
    { encoding: 'utf8' },
  );
  if (diff.status === 2) {
    throw new Error(
      'Les migrations ne correspondent pas à prisma/schema.prisma. Différences (base migrée → schéma) :\n' +
        diff.stdout +
        '\nCrée la migration avec « npm run db:migration -- --name <nom> » au lieu de l’écrire à la main.',
    );
  }
  if (diff.status !== 0) {
    throw new Error(
      `prisma migrate diff a échoué :\n${diff.stdout}\n${diff.stderr}`,
    );
  }

  const url = new URL(process.env.DATABASE_URL ?? '');
  url.searchParams.delete('schema');
  const client = new pg.Client({ connectionString: url.toString() });
  await client.connect();
  try {
    await client.query(`DO $$
      BEGIN
        IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${E2E_RUNTIME_ROLE}') THEN
          CREATE ROLE ${E2E_RUNTIME_ROLE} LOGIN;
        END IF;
      END $$`);
    await client.query(`GRANT app_runtime TO ${E2E_RUNTIME_ROLE}`);
  } finally {
    await client.end();
  }
}
