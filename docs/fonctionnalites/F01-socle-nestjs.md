# F01 : Socle NestJS de l'API

- **Statut** : faite (déploiement en dev à vérifier après la fusion)
- **Issue(s)** : aucune (demande directe du propriétaire)
- **Dépend de** : F00
- **Utilisée par / prévue pour** : toutes les fonctionnalités suivantes (structure des modules, accès à la base, format d'erreur)

## Objectif
Remplacer l'API de test FastAPI par le socle NestJS de production : routes techniques, format d'erreur unique, validation, contrat OpenAPI, accès à la base par Prisma avec un utilisateur IAM sans droit de structure, et migrations exécutées par le Job Cloud Run.

## Règles métier
- `/health` et `/version` gardent exactement leur contrat (F00).
- Toute erreur renvoie `{"detail", "code"}` ; une erreur inattendue renvoie 500 sans détail technique.
- Les entrées invalides renvoient 422 `validation_error` avec le détail par champ.
- La documentation OpenAPI (`/docs`, `/openapi.json`) n'est pas publiée en production (`ENV=prod`).
- L'API se connecte avec l'utilisateur IAM `sa-app-runtime@<projet>.iam`, membre du rôle `app_runtime` (aucun droit de création).
- `/dbup` exécute une requête qui vérifie l'appartenance au rôle `app_runtime` et l'accès au schéma `app` ; en cas d'échec, la cause est écrite dans les journaux de l'API, jamais dans la réponse. Une connexion qui ne s'ouvre pas abandonne après 5 secondes.

## Données concernées
- Schéma PostgreSQL `app` (créé par Prisma Migrate). Le schéma `public` n'est pas utilisé : les tables de l'API de test (`table_01`, `alembic_version`) y restent sans gêner et pourront être supprimées plus tard (validation humaine).
- Migration `20261201000000_init_runtime_role` : rôle `app_runtime` (`NOLOGIN`), `USAGE` sur le schéma `app`, pas de `CREATE`.
- Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| GET | `/health` | Santé (CI, déploiement) | faite |
| GET | `/version` | Version (`package.json`) | faite |
| GET | `/dbup` | Test d'accès à la base : 200 si la connexion et la requête SQL réussissent avec les droits de l'API, sinon 503 `database_unavailable` | faite |
| GET | `/docs`, `/openapi.json` | Contrat OpenAPI (hors production) | faite |

## Écrans
Aucun.

## Critères d'acceptation
- [x] `npm run lint`, `test`, `test:e2e` (avec une base PostgreSQL 16) et `build` passent.
- [x] Les migrations s'appliquent sur une base contenant encore les tables de l'API de test, et se relancent sans erreur.
- [x] L'utilisateur de l'API ne peut pas créer de table (`permission denied for schema app`).
- [x] Démarrage en production : `/health` et `/version` répondent, `/docs` renvoie 404.
- [x] CI : job `ci-api` en Node 24 avec une base PostgreSQL 16 de test ; vérification des agents et relecture en npm.
- [x] Terraform : le Job `my-api-migrate` lance `node scripts/migrate.mjs` ; `my-api` n'a plus de mot de passe de base.
- [x] `/dbup` : 200 pour un utilisateur membre de `app_runtime`, 503 pour un utilisateur sans ces droits ou sans base (tests e2e).
- [ ] Après fusion : journaux du Job (« Utilisateur IAM rattaché au rôle app_runtime »), de l'API (« Connexion à la base : OK »), et `GET /dbup` = 200 en dev.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F02 créera les premières tables (`users`, `auth_sessions`) dans le schéma `app`, avec l'extension `citext` et les `GRANT` vers `app_runtime`.
- F04 posera le mécanisme RLS (`set_config` du périmètre dans une extension du client Prisma).
