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
- Nouvelle migration : modifier `prisma/schema.prisma`, puis `npx prisma migrate dev --create-only --name <nom>` sur une base **locale**, compléter le SQL (droits `GRANT … TO app_runtime`, contraintes, RLS), puis `npm run test:e2e`.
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
