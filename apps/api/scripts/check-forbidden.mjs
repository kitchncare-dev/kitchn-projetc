// Contrôle de lint complémentaire (CLAUDE.md, « Base de données ») :
// les requêtes SQL non paramétrées de Prisma sont interdites dans le code de l'API.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const FORBIDDEN = /\$(queryRawUnsafe|executeRawUnsafe)\b/;
const ROOTS = ['src', 'test'];
const IGNORED = new Set(['generated', 'node_modules']);

function* files(dir) {
  for (const name of readdirSync(dir)) {
    if (IGNORED.has(name)) continue;
    const path = join(dir, name);
    if (statSync(path).isDirectory()) yield* files(path);
    else if (path.endsWith('.ts')) yield path;
  }
}

const offenders = [];
for (const root of ROOTS) {
  for (const file of files(root)) {
    readFileSync(file, 'utf8')
      .split('\n')
      .forEach((line, index) => {
        if (FORBIDDEN.test(line)) offenders.push(`${file}:${index + 1}`);
      });
  }
}

if (offenders.length) {
  console.error(
    'Requêtes SQL non paramétrées interdites ($queryRawUnsafe / $executeRawUnsafe) :',
  );
  for (const offender of offenders) console.error(`  ${offender}`);
  process.exit(1);
}
