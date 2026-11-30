# Conventions de l'API

API : Python 3.12, FastAPI, dans `apps/api`, organisée en modules (voir `vue-ensemble.md`).
Clients : le serveur Next.js (BFF, variable `API_URL`) et, plus tard, les applications mobiles. Le navigateur ne l'appelle jamais directement.
Le contrat de l'API est son schéma **OpenAPI** (`/openapi.json`, documentation sur `/docs`) : chaque route a un `summary`, des modèles de réponse et ses codes d'erreur déclarés.

## Routes techniques existantes (hors version)
| Méthode | Route | Réponse | Rôle |
|---|---|---|---|
| GET | `/` | `{"status": "OK"}` | Racine |
| GET | `/health` | `{"status": "OK"}` | Santé, utilisée par la CI et le déploiement : **ne pas modifier** |
| GET | `/version` | `{"version": "1.0.0"}` | Version de l'API (constante `VERSION` de `app/main.py`) |
| GET | `/bot` | 403 + `{"detail": "vous n'êtes pas autorisé a accéder a cette ressource", "code": "forbidden"}` | Renvoie toujours « interdit » |

## Versions
- Les routes **métier** sont préfixées par **`/v1`** dès la première d'entre elles : les applications mobiles (P3) imposeront de garder les anciennes versions compatibles le temps des mises à jour des magasins d'applications (décision `decisions/0003-stack-marketplace.md`).
- Les routes techniques ci-dessus restent à la racine.
- Dans une même version, on peut **ajouter** (route, champ de réponse, paramètre facultatif) mais jamais supprimer, renommer ou changer le type d'un champ. Un changement incompatible = `/v2` (ADR).

## Nommage
- Ressources au pluriel, en anglais, en minuscules avec tirets : `/v1/establishments`, `/v1/service-requests/{id}`.
- `GET /ressources` (liste), `GET /ressources/{id}`, `POST /ressources`, `PATCH /ressources/{id}`, `DELETE /ressources/{id}` (suppression logique : archivage).
- Sous-ressources quand l'appartenance est forte : `/v1/libraries/{id}/equipment`.
- **Actions métier** (transitions de statut) : `POST /ressources/{id}/<verbe>`, par exemple `POST /v1/quotes/{id}/accept`, `POST /v1/service-requests/{id}/cancel`. On ne modifie jamais un statut par un `PATCH` générique.
- Routes de l'utilisateur connecté sous `/v1/me` (`GET /v1/me`, `GET /v1/me/organizations`).
- Routes du back-office sous `/v1/admin/...`, avec permissions d'administration.
- Champs JSON en `snake_case`, noms tirés du glossaire.

## Formats
- Identifiants : UUID (chaîne).
- Dates : ISO 8601 en UTC avec fuseau (`2026-11-30T14:05:00Z`). Dates sans heure (date d'achat) : `YYYY-MM-DD`.
- Montants : **entiers en centimes** + devise : `{"amount_cents": 4500, "currency": "EUR"}`. Jamais de flottant.
- Statuts et énumérations : chaînes en majuscules (`QUOTE_PENDING`).
- Champs absents ou inconnus : `null`, jamais de chaîne vide.

## Authentification
- `Authorization: Bearer <access_token>` sur toutes les routes `/v1`, sauf les routes publiques : `POST /v1/auth/register`, `/login`, `/refresh`, `/password-reset/*`, `/email-verification/*`.
- Détails : `decisions/0004-authentification-sessions.md`. Autorisations : `securite.md`.
- Quand l'interface a besoin de savoir quoi afficher, la réponse d'une ressource peut contenir `allowed_actions: ["accept", "refuse"]`, calculé par l'API.

## Validation
- Entrées et sorties décrites par des modèles Pydantic ; un modèle d'entrée par opération, `extra="forbid"`.
- Requêtes SQL toujours paramétrées.

## Erreurs
Format unique :
```json
{"detail": "Message lisible en français", "code": "resource_not_found"}
```
- 400 / 422 : entrée invalide ; 401 : non authentifié ; 403 : interdit (permission manquante) ; 404 : introuvable **ou hors périmètre** ; 409 : conflit (transition de statut interdite, double affectation, version obsolète) ; 429 : trop de requêtes ; 500 : erreur interne (sans détail technique ni secret dans le message).
- `code` : identifiant stable en `snake_case`, que le front peut tester (`invalid_transition`, `already_assigned`, `email_taken`).
- Les erreurs de validation 422 gardent le format FastAPI dans `errors` en plus de `detail` et `code: "validation_error"`.

## Pagination et filtres
Paramètres `limit` (défaut 20, max 100) et `offset`. Réponse : `{"items": [...], "total": <n>}`.
Filtres en paramètres de requête simples (`?status=SUBMITTED&establishment_id=…`), tri par `sort=created_at` ou `sort=-created_at`.

## Idempotence et concurrence
- `POST` sensibles (paiement, affectation, acceptation) : en-tête facultatif `Idempotency-Key` ; même clé = même réponse, sans nouvel effet.
- Ressources modifiables par plusieurs personnes (devis, fiche équipement) : champ `version` ; un `PATCH` avec une version obsolète renvoie 409.

## Routes prévues par fonctionnalité
Le détail de chaque route est dans la fiche de sa fonctionnalité (`../fonctionnalites/F<XX>-*.md`). Cette page ne contient que les conventions.
