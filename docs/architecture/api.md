# Conventions de l'API

API : NestJS (TypeScript), dans `apps/api`, organisée en modules (voir `vue-ensemble.md`).
Clients : le serveur Next.js (BFF, variable `API_URL`) et, plus tard, les applications mobiles. Le navigateur ne l'appelle jamais directement.
Le contrat de l'API est son schéma **OpenAPI** généré par `@nestjs/swagger` (`/openapi.json`, documentation sur `/docs`, désactivée en production) : chaque route a un résumé (`@ApiOperation`), des DTO de réponse et ses codes d'erreur déclarés.

## Routes techniques (hors version), reprises à l'identique dans NestJS
| Méthode | Route | Réponse | Rôle |
|---|---|---|---|
| GET | `/health` | `{"status": "OK"}` | Santé, utilisée par la CI et le déploiement : **ne pas modifier** |
| GET | `/version` | `{"version": "<version>"}` | Version de l'API (champ `version` de `apps/api/package.json`) |
| GET | `/dbup` | 200 `{"status": "OK"}` ou 503 `{"detail": "Base de données indisponible", "code": "database_unavailable"}` | Test d'accès de l'API à la base avec ses droits réels (connexion, rôle `app_runtime`, schéma `app`). Ne sert **pas** à la CI ni au déploiement : `/health` ne dépend jamais de la base |

Les routes `/` et `/bot` de l'API de test ne sont pas reprises.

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
- Corrélation : chaque réponse porte l'en-tête `X-Request-Id` (repris de la requête s'il est sûr : 1 à 100 caractères `A-Z a-z 0-9 . _ : -` ; sinon un UUID). Il est enregistré dans le journal d'audit (`request_id`).

## Authentification
- `Authorization: Bearer <access_token>` sur toutes les routes `/v1`, sauf les routes publiques : `POST /v1/auth/register`, `/login`, `/refresh`, `/password-reset/*`, `/email-verification/*`.
- Détails : `decisions/0004-authentification-sessions.md`. Autorisations : `securite.md`.
- Quand l'interface a besoin de savoir quoi afficher, la réponse d'une ressource peut contenir `allowed_actions: ["accept", "refuse"]`, calculé par l'API.

## Validation
- Entrées et sorties décrites par des DTO (`class-validator`) ; un DTO d'entrée par opération ; `ValidationPipe` global avec `whitelist`, `forbidNonWhitelisted` et `transform`.
- Les entités Prisma ne sont jamais renvoyées telles quelles : toujours un DTO de sortie (pas de `password_hash` qui fuit).
- Requêtes SQL toujours paramétrées.

## Erreurs
Format unique :
```json
{"detail": "Message lisible en français", "code": "resource_not_found"}
```
- 400 / 422 : entrée invalide ; 401 : non authentifié ; 403 : interdit (permission manquante) ; 404 : introuvable **ou hors périmètre** ; 409 : conflit (transition de statut interdite, double affectation, version obsolète) ; 429 : trop de requêtes ; 500 : erreur interne (sans détail technique ni secret dans le message).
- `code` : identifiant stable en `snake_case`, que le front peut tester (`invalid_transition`, `already_assigned`, `email_taken`).
- Un filtre d'exceptions global produit ce format pour toutes les erreurs. Erreurs de validation : 422, `code: "validation_error"`, détail par champ dans `errors`. Chaque message de `errors[].messages` est en français et sans le nom technique du champ (« 300 au plus. », « Doit contenir 14 chiffres. ») : il s'affiche tel quel sous le champ. Les messages par défaut de class-validator sont traduits et les messages des DTO perdent leur préfixe « champ doit… » (`core/errors/validation-messages.ts`) ; un nouveau message de DTO s'écrit directement ainsi.

## Pagination et filtres
Paramètres `limit` (défaut 20, max 100) et `offset`. Réponse : `{"items": [...], "total": <n>}`.
Filtres en paramètres de requête simples (`?status=SUBMITTED&establishment_id=…`), tri par `sort=created_at` ou `sort=-created_at`.
Un résumé renvoie des agrégats, jamais la liste qui a servi à les calculer ; une liste qui peut grandir a toujours sa route paginée. Règles d'allègement : `performance-requetes.md`.

## Idempotence et concurrence
- **`Idempotency-Key`** (en-tête facultatif) sur les routes déclarées `@Idempotent()` (`src/core/idempotency/`) : créations que le front peut rejouer depuis sa file (demande, pièce jointe, bibliothèque, équipement et lot d'équipements, justificatif d'équipement, entrée d'historique, justificatif du technicien) et décisions sensibles (envoi de la demande, acceptation d'un devis ou d'une proposition). Le paiement (F17) l'aura aussi.
  - Clé : 1 à 255 caractères parmi lettres, chiffres, `.`, `_`, `:`, `-` (UUID conseillé, une par opération) ; sinon 422 `invalid_idempotency_key`. Propre à l'utilisateur : deux comptes peuvent envoyer la même clé.
  - Même clé, même requête (méthode, chemin, paramètres, corps à l'ordre des clés près, contenu du fichier) : la réponse réussie enregistrée est renvoyée telle quelle avec l'en-tête `Idempotent-Replayed: true`, sans nouvel effet.
  - Même clé, autre requête : 422 `idempotency_key_reused`. Même requête encore en cours : 409 `idempotency_in_progress` (verrou de 2 min, repris ensuite).
  - Échec (4xx, 5xx) : rien n'est enregistré, la clé est libérée ; une nouvelle tentative, même corrigée, est exécutée.
  - Conservation : 8 jours, plus que la file de mutations du front (7 jours, ADR 0013).
  - Limite : si l'instance s'arrête entre l'effet et l'enregistrement de la réponse, la tentative suivante (après le verrou) refait l'opération.
  - Route d'envoi de fichier : `@Idempotent()` au-dessus de `@UseInterceptors(FileInterceptor(...))`, pour que l'empreinte couvre le fichier.
- Ressources modifiables par plusieurs personnes (devis, fiche équipement) : champ `version` ; un `PATCH` avec une version obsolète renvoie 409.

## Routes prévues par fonctionnalité
La liste complète des routes, avec l'état de leur schéma de données et de leur implémentation, est dans `routes.md`. Le détail de chaque route (entrées, sorties, règles) est dans la fiche de sa fonctionnalité (`../fonctionnalites/F<XX>-*.md`). Cette page ne contient que les conventions.
