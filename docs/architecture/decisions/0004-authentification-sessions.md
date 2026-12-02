# 0004 : Authentification et sessions

- **Date** : 2026-11-30 (mise à jour 2026-12-01 : stack NestJS)
- **Statut** : acceptée

## Contexte
La plateforme a trois espaces (restaurateur, technicien, administration), une webapp aujourd'hui et des applications mobiles plus tard. La spécification exige des sessions révocables, sans JWT longue durée.
Contrainte existante : le navigateur ne parle jamais directement à l'API (`API_URL` lue côté serveur Next.js uniquement).

## Décision

### Jetons
- **Access token** : JWT signé (`@nestjs/jwt`), durée **10 minutes**, contient uniquement `sub` (id utilisateur), `sid` (id de session), `exp`, `iat`. Les rôles et permissions ne sont **pas** dans le jeton : ils sont relus en base à chaque requête (une suspension prend effet immédiatement).
- **Refresh token** : chaîne aléatoire opaque (32 octets), **stockée hachée** (SHA-256) dans `auth_sessions`, **renouvelée à chaque utilisation**.
- **Détection de réutilisation** : si un refresh token déjà remplacé est présenté, toute la famille (`token_family_id`) est révoquée.
- Expiration **absolue** (30 jours) et **après inactivité** (7 jours), configurables.
- Clé de signature du JWT : secret dans Secret Manager, transmis par variable d'environnement (`JWT_SECRET`). Ajout à faire par l'humain dans `infra/`.

### Mots de passe
- Hachage **Argon2id** (paquet npm `argon2`), jamais de stockage réversible.
- Limitation de débit sur connexion, inscription et récupération (par IP et par compte), avec `@nestjs/throttler` (stockage Redis quand il existera).

### Web : modèle BFF
```
Navigateur ──cookie HttpOnly──▶ Next.js (serveur) ──Authorization: Bearer <access>──▶ API NestJS
```
- Next.js stocke access et refresh token dans des cookies `HttpOnly`, `Secure`, `SameSite=Lax`, sur son propre domaine.
- Next.js renouvelle l'access token côté serveur via `POST /v1/auth/refresh`.
- Les mutations passent par des Server Actions ou des Route Handlers Next.js, qui vérifient l'origine (protection CSRF).
- Aucun jeton dans `localStorage` / `sessionStorage`, ni dans du JavaScript côté navigateur.

### Mobile (P3)
- L'application appelle directement l'API `/v1` ; refresh token dans le Keychain / Keystore, access token en mémoire.

### Administration
- MFA (TOTP) obligatoire pour les rôles `ADMIN_*`, `SUPER_ADMIN`, `SUPPORT`, `MODERATOR` (F06). Mise en œuvre : exigée par session sur toute route à permission plateforme, quel que soit le rôle ; TOTP sans dépendance, secret chiffré par `MFA_ENCRYPTION_KEY` (Secret Manager), phrase de secours à usage unique (`../../fonctionnalites/F06-back-office.md`).

## Conséquences
- Table `auth_sessions` dès F02 (voir `../modele-donnees.md`).
- Routes : `POST /v1/auth/register`, `/login`, `/refresh`, `/logout`, `/logout-all`, `GET /v1/auth/sessions`, `DELETE /v1/auth/sessions/{id}` (voir `../api.md`).
- La suspension d'un compte révoque toutes ses sessions.
- L'adresse IP et l'agent utilisateur sont des données personnelles : durée de conservation à fixer (proposition : 90 jours après expiration, purge par tâche de maintenance).
