# F00 : Socle technique

- **Statut** : faite (avec l'API de test FastAPI) ; à reprendre dans NestJS par F01
- **Issue(s)** : #28 (route `/version`)
- **Dépend de** : Aucune
- **Utilisée par / prévue pour** : toutes les fonctionnalités ; la CI et `deploy.yml` (routes de santé)

## Objectif
Fournir le socle technique : une API et un front déployables sur Cloud Run, avec des routes de santé utilisées par la CI et le déploiement, et une route indiquant la version de l'API.

## Règles métier
- `GET /health` (API) et `GET /api/health` (front) renvoient toujours `{"status": "OK"}` : contrat de la CI et du déploiement, il ne change pas, quelle que soit la stack.
- `GET /version` renvoie `{"version": "<version>"}`. Dans NestJS, la valeur vient du champ `version` de `apps/api/package.json`.
- Ces routes sont publiques (aucune authentification) et hors préfixe `/v1`.
- Les routes `/` et `/bot` de l'API de test ne sont pas reprises dans NestJS.

## Données concernées
Aucune.

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| GET | `/health` | Santé (CI, déploiement) | faite (test), à reprendre (F01) |
| GET | `/version` | Version de l'API | faite (test), à reprendre (F01) |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Santé du front | `/api/health` | sans objet |

## Critères d'acceptation
- [x] `GET /health` renvoie 200 et `{"status": "OK"}`.
- [x] `GET /version` renvoie 200 et la version de l'API.
- [ ] Les deux critères vérifiés par un test e2e NestJS (F01).

## Ce qu'il faut prévoir pour les fonctionnalités liées
Aucun.
