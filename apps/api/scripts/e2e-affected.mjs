#!/usr/bin/env node
// Tests e2e touchés par une modification : lance seulement les fichiers e2e concernés par les fichiers modifiés
// depuis une référence git (branche cible de la PR), effets de bord compris.
//
//   node scripts/e2e-affected.mjs [--base <ref>] [--dry-run]     (par défaut : --base origin/dev)
//   node scripts/e2e-affected.mjs --files a,b --dry-run          (liste donnée à la main, pour vérifier la sélection)
//
// Règles :
// 1. Tout est relancé si un fichier « transversal » change (schéma et migrations Prisma, src/core, app.module,
//    main, dépendances, configuration de Vitest, aides de test, ce script, la CI) ou un fichier inconnu de l'API.
// 2. Un fichier e2e modifié est relancé.
// 3. Un fichier de src/modules/<module>/ change : le module, puis tous ceux qui l'importent (directement ou non,
//    lu dans les *.module.ts : les effets de bord suivent les dépendances réelles), sont « touchés » ; chaque
//    fichier e2e qui exerce un module touché est relancé (table E2E_MODULES ci-dessous).
// 4. Un module touché qu'aucun fichier e2e n'exerce : tout est relancé (prudence plutôt qu'un trou).
// La suite complète reste lancée à chaque fusion dans dev (ci.yml, événement push).

import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const API = join(dirname(fileURLToPath(import.meta.url)), '..');
const MODULES = join(API, 'src/modules');
const TESTS = join(API, 'test');

/** Modules exercés par chaque fichier e2e (un nouveau fichier e2e s'ajoute ici ; absent : relancé à chaque fois). */
const E2E_MODULES = {
  'admin-organizations': ['admin', 'organizations'],
  'admin-roles': ['admin', 'permissions'],
  'admin-users': ['admin', 'users'],
  app: [],
  appearance: ['appearance'],
  audit: ['audit'],
  auth: ['auth', 'legal', 'users'],
  brands: ['catalog'],
  catalog: ['catalog'],
  database: [],
  dispatch: ['dispatch', 'technicians', 'requests'],
  events: ['events', 'dispatch', 'messages'],
  'redis-event-bus': [],
  'equipment-documents': ['equipment', 'files'],
  'equipment-history': ['equipment'],
  'equipment-plate-readings': ['equipment', 'catalog', 'files'],
  equipment: ['equipment', 'catalog'],
  idempotency: [],
  interventions: ['interventions', 'quotes', 'dispatch'],
  'mail-outbox': ['mail'],
  messages: ['messages', 'files', 'tracking'],
  mfa: ['auth'],
  notifications: ['notifications', 'mail'],
  'on-site': ['dispatch', 'quotes', 'schedule'],
  organizations: ['organizations', 'geocoding'],
  'password-reset': ['auth', 'mail'],
  permissions: ['permissions'],
  'profile-photo': ['users', 'files', 'technicians'],
  rls: [],
  'service-requests': ['requests', 'pricing'],
  'technician-coverage': ['technicians', 'geocoding'],
  technicians: ['technicians', 'files'],
  reviews: ['reviews', 'dispatch'],
  'travel-fees': ['pricing'],
};

/** Toujours relancés dès qu'un test e2e tourne : démarrage de l'application et cloisonnement (RLS). */
const ALWAYS = ['app', 'rls'];

/** Fichiers de l'API sans effet sur les tests. */
const IGNORED = [/\.md$/, /^Dockerfile$/, /^\.dockerignore$/, /^\.gitignore$/];

/** Hors de l'API, ce qui relance tout (la CI et ce script). */
const FULL_OUTSIDE = [/^\.github\/workflows\/ci\.yml$/];

function args() {
  const argv = process.argv.slice(2);
  const at = argv.indexOf('--base');
  return {
    base: at >= 0 ? argv[at + 1] : 'origin/dev',
    dryRun: argv.includes('--dry-run'),
    files: argv.includes('--files') ? argv[argv.indexOf('--files') + 1].split(',') : null,
  };
}

function changedFiles(base) {
  const root = execFileSync('git', ['rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
  const out = execFileSync('git', ['diff', '--name-only', `${base}...HEAD`], { cwd: root, encoding: 'utf8' });
  return out.split('\n').filter(Boolean);
}

/** Graphe « module → modules qu'il importe », lu dans les *.module.ts. */
function moduleGraph() {
  const graph = new Map();
  for (const name of readdirSync(MODULES)) {
    const file = join(MODULES, name, `${name}.module.ts`);
    const deps = new Set();
    if (existsSync(file)) {
      for (const match of readFileSync(file, 'utf8').matchAll(/from '\.\.\/([a-z0-9-]+)\//g)) deps.add(match[1]);
    }
    graph.set(name, deps);
  }
  return graph;
}

/** Modules touchés : les modules modifiés et tous ceux qui en dépendent, transitivement. */
function affectedModules(changed, graph) {
  const touched = new Set(changed);
  let grew = true;
  while (grew) {
    grew = false;
    for (const [name, deps] of graph) {
      if (!touched.has(name) && [...deps].some((dep) => touched.has(dep))) {
        touched.add(name);
        grew = true;
      }
    }
  }
  return touched;
}

function select(files) {
  const allE2e = readdirSync(TESTS)
    .filter((f) => f.endsWith('.e2e-spec.ts'))
    .map((f) => f.replace('.e2e-spec.ts', ''));
  const full = (reason) => ({ full: true, reason, tests: allE2e });

  const unmapped = allE2e.filter((name) => !(name in E2E_MODULES));
  const specs = new Set(unmapped);
  const modules = new Set();
  let apiTouched = false;

  for (const path of files) {
    if (FULL_OUTSIDE.some((re) => re.test(path)) || path === 'apps/api/scripts/e2e-affected.mjs')
      return full(`${path} modifié`);
    if (!path.startsWith('apps/api/')) continue;
    const rel = path.slice('apps/api/'.length);
    if (IGNORED.some((re) => re.test(rel))) continue;
    apiTouched = true;
    const spec = rel.match(/^test\/([a-z0-9-]+)\.e2e-spec\.ts$/);
    if (spec) {
      specs.add(spec[1]);
      continue;
    }
    const mod = rel.match(/^src\/modules\/([a-z0-9-]+)\//);
    if (mod) {
      modules.add(mod[1]);
      continue;
    }
    // Schéma, migrations, src/core, app.module, main, dépendances, configuration, aides de test…
    return full(`${rel} est transversal`);
  }
  if (!apiTouched) return { full: false, reason: 'aucun fichier de l’API ne change', tests: [] };

  const touched = affectedModules(modules, moduleGraph());
  for (const name of touched) {
    const covering = Object.entries(E2E_MODULES).filter(([, mods]) => mods.includes(name));
    if (covering.length === 0) return full(`le module ${name} n'est exercé par aucun fichier e2e de la table`);
    for (const [spec] of covering) specs.add(spec);
  }
  if (specs.size) for (const spec of ALWAYS) specs.add(spec);
  return {
    full: false,
    reason: touched.size ? `modules touchés : ${[...touched].sort().join(', ')}` : 'fichiers e2e modifiés',
    tests: [...specs].filter((s) => allE2e.includes(s)).sort(),
  };
}

const { base, dryRun, files } = args();
const choice = select(files ?? changedFiles(base));
console.log(`Tests e2e (base ${base}) : ${choice.full ? 'tous' : `${choice.tests.length} fichier(s)`} : ${choice.reason}`);
if (choice.tests.length) console.log(`  ${choice.tests.join(' ')}`);
if (process.env.GITHUB_STEP_SUMMARY) {
  const summary = `### Tests e2e : ${choice.full ? 'suite complète' : `${choice.tests.length} fichier(s)`}\n${choice.reason}\n\n${choice.tests.map((t) => `- ${t}`).join('\n')}\n`;
  execFileSync('sh', ['-c', 'cat >> "$GITHUB_STEP_SUMMARY"'], { input: summary });
}
if (dryRun || choice.tests.length === 0) process.exit(0);

const vitestArgs = ['vitest', 'run', '--config', './vitest.config.e2e.ts'];
if (!choice.full) vitestArgs.push(...choice.tests.map((t) => `test/${t}.e2e-spec.ts`));
const run = spawnSync('npx', ['--no-install', ...vitestArgs], { cwd: API, stdio: 'inherit' });
process.exit(run.status ?? 1);
