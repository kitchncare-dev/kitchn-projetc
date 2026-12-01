# F02 : Comptes et authentification

- **Statut** : en cours (sessions, profil et documents légaux faits ; e-mails de vérification et de réinitialisation à faire dans F02b, après le choix du fournisseur d'e-mail)
- **Issue(s)** : aucune (demande directe du propriétaire)
- **Dépend de** : F01
- **Utilisée par / prévue pour** : F03 (rôles, permissions), F04 (organisations et membres), F06 (suspension, MFA admin) et toutes les routes protégées

## Objectif
Un utilisateur crée son compte en acceptant les documents légaux en vigueur, se connecte, gère ses sessions (appareils) et son profil, et change son mot de passe. Toute route de l'API exige une session active, sauf les routes marquées publiques.

## Règles métier
- **Garde globale** : toute route exige `Authorization: Bearer <access_token>` d'une session active, sauf `@Public()`. La session et le statut du compte sont relus en base à chaque requête : une révocation ou une suspension prend effet immédiatement.
- **Jetons** (ADR 0004) : access token JWT HS256 de 10 minutes (`sub`, `sid`) ; refresh token opaque de 32 octets, stocké sous forme d'empreinte SHA-256, **renouvelé à chaque utilisation**.
- **Session** = famille de refresh tokens (`token_family_id`), identifiant exposé `session_id`. Expiration après 7 jours d'inactivité et au plus tard 30 jours après l'ouverture.
- **Réutilisation d'un refresh token déjà remplacé** : toute la session est révoquée (`refresh_token_reused`).
- **Mot de passe** : 12 à 128 caractères, haché en Argon2id. Connexion refusée avec le même message que le compte existe ou non (`invalid_credentials`, temps de réponse comparable). Un compte suspendu reçoit `account_suspended` (403).
- **Changement de mot de passe** : ancien mot de passe exigé ; toutes les **autres** sessions sont fermées.
- **Inscription** : les versions en vigueur des CGU et de la politique de confidentialité doivent être acceptées (`legal_acceptance_required`) ; adresse unique sans tenir compte de la casse (`email_taken`, 409).
- **Documents légaux** : une version « 0-provisoire » de chaque document est créée par la migration (décision du propriétaire du 2026-12-01). Publier une nouvelle version = migration qui insère la ligne ; `GET /v1/me` renvoie alors les documents à accepter (`pending_legal_document_ids`).
- **Limitation des tentatives** : 10 par minute (variable `AUTH_RATE_LIMIT`) par adresse e-mail visée sur l'inscription et la connexion, par utilisateur sur le changement de mot de passe ; compteurs en mémoire par instance (Redis plus tard). Pas de limitation par adresse IP tant que le BFF ne transmet pas l'adresse du client.
- **Clé de signature** : variable `JWT_SECRET` (au moins 32 caractères, Secret Manager). Obligatoire sur Cloud Run (`ENV` = `dev` ou `prod`) : l'API refuse de démarrer sans elle.
- **Données personnelles** : l'adresse IP n'est pas enregistrée pour l'instant (elle serait celle du BFF) ; l'agent utilisateur est tronqué à 500 caractères.

## Données concernées
Tables `users`, `auth_sessions`, `legal_documents`, `user_legal_acceptances` et extension `citext` (migration `f02_accounts_sessions`). Voir `../architecture/modele-donnees.md`.
Droits de `app_runtime` : `SELECT, INSERT, UPDATE` sur `users` et `auth_sessions` ; `SELECT` sur `legal_documents` ; `SELECT, INSERT` sur `user_legal_acceptances`. Aucun `DELETE`.

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| POST | `/v1/auth/register` | Créer un compte et ouvrir une session | faite |
| POST | `/v1/auth/login` | Se connecter | faite |
| POST | `/v1/auth/refresh` | Renouveler les jetons | faite |
| POST | `/v1/auth/logout` | Fermer la session courante | faite |
| POST | `/v1/auth/logout-all` | Fermer toutes ses sessions | faite |
| GET | `/v1/auth/sessions` | Lister ses sessions actives | faite |
| DELETE | `/v1/auth/sessions/{id}` | Révoquer une session | faite |
| POST | `/v1/me/password` | Changer son mot de passe | faite |
| GET | `/v1/me` | Son profil et les documents légaux à accepter | faite |
| PATCH | `/v1/me` | Modifier son profil | faite |
| GET | `/v1/legal-documents/current` | Documents légaux en vigueur | faite |
| POST | `/v1/me/legal-acceptances` | Accepter des documents légaux | faite |
| POST | `/v1/auth/email-verification/request` et `/confirm` | Vérification de l'adresse e-mail | prévue (F02b) |
| POST | `/v1/auth/password-reset/request` et `/confirm` | Réinitialisation du mot de passe | prévue (F02b) |

## Écrans
Aucun dans cette PR (les écrans de connexion et d'inscription viendront avec le BFF Next.js).

## Critères d'acceptation
- [x] Inscription, connexion, profil, sessions, déconnexion, changement de mot de passe et acceptation des documents légaux couverts par des tests e2e sur PostgreSQL.
- [x] Réutilisation d'un refresh token remplacé : session entière révoquée, access token refusé.
- [x] Message identique pour un compte inconnu et un mauvais mot de passe.
- [x] Champs inconnus refusés (422), mot de passe jamais renvoyé.
- [x] `app_runtime` sans `DELETE` ni `TRUNCATE` sur les tables de F02 (test e2e).
- [ ] Secret `jwt-secret` et variable `JWT_SECRET` sur `my-api` (Terraform, humain) avant le déploiement.
- [ ] F02b : vérification d'adresse et réinitialisation du mot de passe par e-mail (après ADR du fournisseur d'e-mail).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F03 ajoutera `@RequirePermission(...)` à côté de la garde d'authentification (contexte `AuthContext` : `userId`, `sessionId`), et `GET /v1/me` renverra les rôles.
- F04 ajoutera les organisations de l'utilisateur à `GET /v1/me`.
- F06 suspend un compte en passant `users.status` à `SUSPENDED` (avec `suspended_at`) puis en révoquant ses sessions : la garde refuse alors toute requête.
- F02b créera `email_verification_tokens` et `password_reset_tokens` (empreinte du jeton, expiration, `used_at`).
