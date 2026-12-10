# AGENTS.md : API NestJS

Règles générales : `CLAUDE.md` à la racine. Architecture : `docs/architecture/vue-ensemble.md`.

## Versions (plus récentes que ce que tu connais peut-être)
- **NestJS 12** : paquets **ESM uniquement**. Les imports relatifs se terminent par `.js` ; pas de `__dirname` (utilise `import.meta.dirname`). Documentation : https://docs.nestjs.com/llms.txt.
- **Prisma 7** : générateur `prisma-client` (client généré dans `src/generated/prisma/`, jamais commité), adaptateur `@prisma/adapter-pg` obligatoire, configuration de la CLI dans `prisma.config.ts` (plus d'`url` dans `schema.prisma`).
- **Vitest** (pas Jest) : `vi.fn()`, `vi.spyOn()`. **oxlint** pour le lint.

## Organisation
- `src/main.ts` démarre l'application ; `src/app.setup.ts` applique les réglages communs (filtre d'erreurs, `ValidationPipe`, OpenAPI), aussi utilisés par les tests e2e.
- `src/core/` : transversal (`database/`, `errors/`). `src/health/` : `/health` et `/version` (F00).
- `src/modules/<module>/` : un dossier par domaine, créé avec la fonctionnalité qui en a besoin.
- Tests unitaires à côté du code (`*.spec.ts`) ; tests HTTP et base dans `test/` (`*.e2e-spec.ts`).

## Base de données
- Schéma PostgreSQL **`app`** (pas `public`) : `?schema=app` dans `DATABASE_URL`, option `schema` de l'adaptateur.
- Accès uniquement par `PrismaService` dans les services. SQL brut seulement par `$queryRaw` en gabarit ; `$queryRawUnsafe` / `$executeRawUnsafe` bloqués par `npm run lint`.
- Nouvelle migration (jamais écrite de zéro) : modifier `prisma/schema.prisma`, puis `npm run db:migration -- --name <nom>` sur une base **de test** (`DATABASE_URL`, utilisateur autorisé à créer une base fantôme), compléter **à la fin** du fichier généré (droits `GRANT … TO app_runtime`, contraintes `CHECK`, RLS, données de référence), puis `npm run test:e2e` : il échoue si la base migrée ne correspond pas exactement au schéma (`prisma migrate diff`).
- **Row-Level Security** (ADR 0007) : l'utilisateur de la requête est posé sur chaque connexion par `RlsPool` (`src/core/database/rls-pool.ts`). Une nouvelle table d'organisation active la RLS dans sa migration ; hors requête authentifiée, ces tables sont vides. En e2e, l'API se connecte avec le rôle `e2e_runtime` (soumis à la RLS) ; `E2E_OWNER_DATABASE_URL` donne l'adresse du propriétaire pour inspecter la base.
- `scripts/migrate.mjs` : utilisé par le Job Cloud Run `my-api-migrate` ; ne le lance jamais contre une base Cloud SQL.

## Commandes (depuis la racine du dépôt)
```bash
npm --prefix apps/api ci
npm --prefix apps/api run lint
npm --prefix apps/api run test
npm --prefix apps/api run test:e2e
npm --prefix apps/api run build
```
`test:e2e` applique les migrations sur la base désignée par `DATABASE_URL` (base de test uniquement, par exemple `postgresql://app:test@localhost:5432/app?schema=app`). Sans `DATABASE_URL`, les tests de la base sont ignorés.

Tests ciblés (gain de temps en local et en CI) :
- `npm run test:changed -- <ref>` : tests unitaires qui importent un fichier modifié depuis `<ref>` (Vitest `--changed`).
- `npm run test:e2e:affected -- --base <ref> [--dry-run]` : fichiers e2e des modules modifiés et de ceux qui en dépendent (`scripts/e2e-affected.mjs`) ; suite complète si `prisma/`, `src/core/`, la configuration ou la CI changent.
- En CI, une PR ne lance que ces tests ciblés ; chaque fusion dans `dev` relance toute la suite. Un nouveau fichier `test/*.e2e-spec.ts` s'ajoute à la table `E2E_MODULES` du script (sinon il tourne à chaque PR).
