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
| Temps réel | **Socket.IO** (adaptateur Redis) | Canal de notification, jamais source de vérité (à partir de F14) |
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
| Redis | F12, F14 | **Memorystore for Redis**, IP privée dans le VPC de `0005` | Taille, coût permanent |
| Workers BullMQ | F12, F14 | Service Cloud Run séparé, CPU toujours alloué, `min_instances = 1` | Ou worker pool Cloud Run |
| Socket.IO | F14 | Sur `my-api` avec affinité de session + adaptateur Redis | Limite de durée des connexions Cloud Run (60 min) |
| Stockage de fichiers | F09, F10 | **Cloud Storage**, bucket privé, URLs signées courtes | Antivirus |
| Cartographie | F11, F14 | — | Fournisseur (coût, couverture, conditions) |
| Email / SMS / push | F02, F12 | — | Fournisseurs |
| Paiement | F17 | Stripe Connect à étudier | Modèle économique (`../../fonctionnalites/regles-a-valider.md`) |
| Observabilité | avant la prod | Cloud Logging (logs JSON) + Sentry | Sentry ou Error Reporting seul |

## Transition depuis l'API de test
F01 remplace `apps/api` par un projet NestJS. Ce changement touche des fichiers **réservés à l'humain**, à modifier dans la même PR ou juste avant :

| Fichier | Changement |
|---|---|
| `CLAUDE.md` | Stack, commandes de l'API (`npm --prefix apps/api ci`, `run lint`, `run test`, `run build`), règles Prisma |
| `.github/workflows/ci.yml` | Job `ci-api` : Node au lieu de Python, base PostgreSQL de test (conteneur de service) pour les migrations |
| `.github/workflows/deploy.yml` et `apps/api/Dockerfile` | Image Node de l'API ; le Job de migration et la vérification `/health` restent dans le même ordre |
| `.github/scripts/verify-agent-work.sh` et générateurs des workflows d'agents | Commandes de test de l'API, installation des dépendances |
| `.claude/settings.json` | Autoriser `npm --prefix apps/api ci/run lint/run test/run build` et `npx prisma …` (lecture seule : `validate`, `format`, `migrate diff`) |
| `infra/modules/app/main.tf` | Commande du Job de migration (`npm run db:migrate` au lieu d'`alembic upgrade head`), secret d'URL de la base pour les migrations, connexion privée (`0005`), utilisateur IAM de l'API (`0006`) |

Les routes `/health` et `/version` (F00) sont reprises à l'identique dans NestJS.

## Conséquences
- Tant que F01 n'est pas fusionnée, la doc décrit la cible et le code de `apps/api` reste l'API de test : les agents ne développent **aucune** fonctionnalité métier en Python.
- Toute nouvelle dépendance npm est justifiée dans la PR qui l'ajoute.
