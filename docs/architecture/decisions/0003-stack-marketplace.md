# 0003 : Stack de production de la marketplace CHR

- **Date** : 2026-12-01
- **Statut** : acceptée
- **Source** : spécification fonctionnelle et technique de la marketplace de maintenance CHR (v1.0, 30/11/2026), partie 1.

## Contexte
L'API FastAPI (Python) présente dans `apps/api` a servi uniquement à mettre au point l'infrastructure et le pipeline (Cloud Run, CI, déploiement, migrations, agents). Elle n'a aucune valeur métier.
La stack de production est celle de la spécification : TypeScript de bout en bout, API NestJS, Prisma, PostgreSQL.

## Décision

### Stack retenue

| Couche | Technologie | Rôle |
|---|---|---|
| Langage | **TypeScript** (mode `strict`), Node 24 | Commun au front, à l'API et au mobile. API en ESM (NestJS 12) |
| Front web | **Next.js 16** (App Router) + React 19 | Webapp responsive, trois espaces, rôle de BFF (voir `0004`) |
| UI | **Tailwind 4 + shadcn/ui** | Skill `kitchn-design` |
| API | **NestJS** | Règles métier, monolithe modulaire |
| Contrat | **REST + OpenAPI** (`@nestjs/swagger`) | Contrat entre front, mobile et API |
| Validation | **DTO + `class-validator` / `class-transformer`** (`ValidationPipe` global, `whitelist` et `forbidNonWhitelisted`) | Listes blanches de champs |
| Base | **PostgreSQL 16** (Cloud SQL) + **PostGIS** | Source de vérité |
| ORM | **Prisma 7** (driver adapter `@prisma/adapter-pg`) | Accès aux données typé, requêtes paramétrées ; schéma PostgreSQL `app` |
| Migrations | **Prisma Migrate** (fichiers SQL versionnés) | Voir `0002-migrations-prisma.md` |
| Cache et tâches | **Redis + BullMQ** | Diffusion par vagues, expirations, rappels, notifications (à partir de F12) |
| Temps réel | **Relevé allégé, puis SSE** relayé par le BFF (ADR 0027, 2026-12-25 ; remplace Socket.IO) | Canal de notification, jamais source de vérité (à partir de F14) |
| Authentification | Module NestJS (`@nestjs/jwt`, `argon2`) | Voir `0004-authentification-sessions.md` |
| Tests | **Vitest + Supertest** (API, défaut de NestJS 12), **Playwright** (parcours navigateur) | |
| Qualité | **oxlint** (API, défaut de NestJS 12), ESLint (front), Prettier, TypeScript strict | |
| Hébergement | **Cloud Run** (`my-api`, `my-web-app`), Docker | Inchangé |
| CI/CD | **GitHub Actions** | Inchangé |
| Mobile (P3) | React Native + Expo | Consomme l'API `/v1` |

### Organisation du dépôt (monorepo)
Adaptation de la section 1.2 de la spécification aux noms de dossiers déjà utilisés par le pipeline (`infra/`, `docs/`, protégés par `CODEOWNERS`) :

```text
apps/
  api/          # NestJS (remplace l'API de test FastAPI)
  web/          # Next.js
  mobile/       # Expo, phase P3
packages/       # créés au premier besoin réel, pas avant
  contracts/    # DTO et types partagés, ou client généré depuis OpenAPI (décision dans F01)
infra/          # Terraform (= « infrastructure/ » de la spécification)
docs/           # base de connaissance (= « documentation/ » de la spécification)
```
Gestion du monorepo : **npm workspaces** (npm est déjà utilisé par `apps/web`).

### Briques dont le fournisseur reste à choisir
Un ADR est écrit **avant** la fonctionnalité qui en a besoin ; un agent ne choisit jamais seul un fournisseur.

| Brique | Nécessaire pour | Piste privilégiée sur Google Cloud | À décider |
|---|---|---|---|
| Redis | F12, F14 | **Memorystore for Redis** BASIC 1 Go, IP privée, AUTH + TLS (décidé : `0010-notifications-sendgrid-redis.md`) | Taille pour F14 |
| Workers BullMQ | F12, F14 | Service Cloud Run `my-api-worker`, CPU toujours alloué, une instance (décidé : `0010`) | Nombre d'instances avec F14 |
| SSE (ADR 0027, remplace Socket.IO) | F14 | Flux de `my-api` relayé par `my-web-app`, diffusion par Redis | Flux fermés avant 5 min puis rouverts ; une instance de chaque reste allumée tant qu'un écran est ouvert |
| Stockage de fichiers | F08, F09, F10 | **Cloud Storage**, bucket privé, URLs signées courtes (décidé : `0008-stockage-fichiers-cloud-storage.md`) | Antivirus (décidé : `0028-antivirus-fichiers.md`) |
| Cartographie | F11, F14 | **Google Maps Geocoding** + PostGIS (décidé : `0009-geocodage-google-maps.md`) ; fond de carte **OpenFreeMap + MapLibre GL** (décidé : `0015-fond-de-carte-openfreemap.md`) | Temps de trajet (F14) |
| Email / SMS / push | F02, F12 | E-mail : **SendGrid** (décidé : `0010`) | SMS, push |
| Paiement | F17 | Stripe Connect à étudier | Modèle économique (`../../fonctionnalites/regles-a-valider.md`) |
| Observabilité | avant la prod | Cloud Logging (logs JSON) + Sentry | Sentry ou Error Reporting seul |

## Transition depuis l'API de test
Faite par F01 : `apps/api` est en NestJS ; `CLAUDE.md`, la CI (`ci-api` en Node 24 avec PostgreSQL de test), la vérification et la relecture des agents (commandes npm) et le Job de migration (`node scripts/migrate.mjs`) sont à jour.
Reste à faire par l'humain : autoriser dans `.claude/settings.json` les commandes `npm --prefix apps/api run lint|test|test:e2e|build` et `npm --prefix apps/api ci`, et retirer les mentions de FastAPI / pytest dans `.claude/agents/developer.md` et `reviewer.md`.

## Conséquences
- Toute nouvelle dépendance npm est justifiée dans la PR qui l'ajoute.
