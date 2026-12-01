import { execFileSync } from 'node:child_process';

/** Avant les tests e2e : applique toutes les migrations sur la base de test, si DATABASE_URL est définie. */
export default function setup(): void {
  if (!process.env.DATABASE_URL) {
    console.warn(
      'DATABASE_URL absente : les tests e2e de la base sont ignorés.',
    );
    return;
  }
  execFileSync('npx', ['--no-install', 'prisma', 'migrate', 'deploy'], {
    stdio: 'inherit',
  });
}
