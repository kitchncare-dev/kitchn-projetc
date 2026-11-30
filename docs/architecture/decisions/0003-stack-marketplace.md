# 0003 : Stack de la marketplace CHR : adaptation de la spécification au socle existant

- **Date** : 2026-11-30
- **Statut** : acceptée
- **Remplace** : rien. Complète `0001-architecture-generale.md`.

## Contexte
La spécification fonctionnelle et technique de la marketplace de maintenance CHR (v1.0, 30/11/2026) recommande une stack « tout TypeScript » : NestJS, Prisma, Redis + BullMQ, Socket.IO, monorepo avec `packages/`.
Le socle déjà en place (pipeline des agents, CI, `deploy.yml`, Cloud Run Job de migration, `CLAUDE.md`) repose sur **FastAPI (Python 3.12) + Alembic**, et fonctionne de bout en bout en dev.

Changer de langage côté API obligerait à refaire la CI, le déploiement, le Job de migration, les Dockerfiles et les règles des agents, pour un bénéfice faible à ce stade : les besoins de la spécification (API REST documentée en OpenAPI, validation stricte, transactions, PostGIS, monolithe modulaire) sont tous couverts par l'écosystème Python.

## Décision

### Ce qu'on garde de la spécification
- **API-first** : la webapp et les futures applications mobiles consomment la même API et les mêmes règles métier.
- **Monolithe modulaire** : un seul service API, découpé en modules métier aux frontières explicites (voir `../vue-ensemble.md`). Pas de microservices.
- **PostgreSQL source de vérité**, UUID, `timestamptz`, contraintes d'intégrité, PostGIS pour la géographie.
- **Règles métier uniquement dans l'API** : le front n'implémente aucune règle de tarification, d'attribution, d'autorisation ou de transition de statut.
- Sécurité dès le départ : sessions révocables, RBAC + périmètre d'organisation, audit (voir `0004-authentification-sessions.md` et `../securite.md`).

### Correspondance entre la spécification et la stack retenue

| Besoin (spécification) | Recommandé par la spec | **Retenu** | Remarque |
|---|---|---|---|
| API métier | NestJS | **FastAPI** (Python 3.12) | Un module = un `APIRouter` + services + modèles |
| Contrat API | OpenAPI/Swagger | **OpenAPI généré par FastAPI** (`/openapi.json`) | Sert de contrat pour le front et le mobile |
| Validation | DTO NestJS | **Pydantic v2** | Listes blanches de champs : un schéma d'entrée par opération |
| ORM | Prisma | **SQLAlchemy 2** (modèles déclaratifs) | Requêtes paramétrées uniquement |
| Migrations | Prisma Migrate | **Alembic** + Job `my-api-migrate` | Voir `0002-migrations-alembic.md` |
| Géospatial | PostGIS | **PostGIS** (extension Cloud SQL) + GeoAlchemy2 | Activé par migration quand F11 arrive |
| Front | Next.js + React | **Next.js 16**, React 19 | Inchangé |
| UI | Tailwind + shadcn/ui | **Tailwind 4 + shadcn/ui** | Skill `kitchn-design` |
| Session web | Cookie HttpOnly, BFF | **BFF Next.js** : le navigateur ne parle qu'au serveur Next | Déjà imposé par `API_URL` côté serveur |
| Tests API | Jest + Supertest | **pytest + httpx** (`TestClient`) | |
| Tests navigateur | Playwright | **Playwright** (plus tard) | Ajout à justifier dans la PR |
| Hébergement | Docker | **Cloud Run** (dev et prod) | Inchangé |
| CI/CD | GitHub Actions | **GitHub Actions** | Inchangé |
| Environnements | local / staging / production | **local / dev (= recette) / prod** | Le projet GCP dev joue le rôle de staging |
| Mobile | React Native + Expo | **React Native + Expo** (P3) | Consomme l'API publique `/v1` |

### Briques reportées : décision à prendre avant la fonctionnalité qui en a besoin

| Brique | Nécessaire pour | Option privilégiée aujourd'hui | Ce qui reste à décider |
|---|---|---|---|
| Tâches asynchrones, vagues de diffusion, expirations, rappels | F13, F14 | **Table `outbox_events` + traitement par Cloud Tasks / Cloud Scheduler** appelant des routes internes de l'API | Ou Redis (Memorystore) + worker : coût permanent. Changement d'`infra/` fait par l'humain |
| Temps réel | F12, F14 | **Rafraîchissement périodique (polling) puis SSE** ; l'état fait toujours foi via l'API | WebSockets sur Cloud Run (connexions limitées dans le temps) si le besoin est confirmé |
| Stockage de fichiers | F09, F10 | **Bucket Cloud Storage privé** + URLs signées courtes | Analyse antivirus |
| Cartographie (géocodage, temps de trajet) | F11, F14 | — | Fournisseur (coût, couverture, conditions) |
| Email / SMS / push | F02, F12 | — | Fournisseurs |
| Paiement | F17 | Stripe Connect à étudier | Modèle économique et flux de fonds (voir `../../fonctionnalites/regles-a-valider.md`) |
| Observabilité | avant la prod | Cloud Logging (logs JSON structurés) + Error Reporting | Sentry ou non |

Chaque brique fait l'objet d'un ADR (`000N-<brique>.md`) **avant** le développement de la fonctionnalité qui en dépend. Un agent ne choisit jamais seul un fournisseur externe : il s'arrête et pose la question.

### Organisation du dépôt
On garde l'arborescence actuelle (`apps/api`, `apps/web`, `infra/`, `docs/`). Pas de `packages/` partagés : le contrat commun est le schéma **OpenAPI** de l'API. Si le front a besoin de types, ils seront **générés** depuis `openapi.json` (décision à prendre dans un ADR le moment venu), jamais recopiés à la main.

## Conséquences
- `CLAUDE.md`, la CI et le déploiement restent valables sans modification.
- Les sections de la spécification qui citent NestJS, Prisma ou BullMQ se lisent avec la table de correspondance ci-dessus.
- Nouvelles dépendances pip prévisibles (à justifier dans la PR qui les ajoute) : `pydantic-settings`, `argon2-cffi`, `pyjwt`, `email-validator`, `geoalchemy2`.
- Si l'on voulait revenir à NestJS, il faudrait modifier `CLAUDE.md`, `.github/` et les Dockerfiles : décision humaine, nouvel ADR.
