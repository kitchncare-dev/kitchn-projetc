# F03 : Rôles, permissions et contrôle de périmètre

- **Statut** : en cours
- **Issue(s)** : à renseigner
- **Dépend de** : F02
- **Utilisée par / prévue pour** : F04 (rôles d'organisation, remplit `organizations`), toutes les routes métier (`@RequirePermission`)

## Objectif
Savoir ce qu'un utilisateur a le droit de faire : rôles plateforme et permissions effectives. Première étape : modèle de données et route `GET /v1/me/permissions`.

## Règles métier
- `GET /v1/me/permissions` est réservée aux utilisateurs connectés (garde d'authentification globale).
- Réponse : `{ platform: { roles, permissions }, organizations: [] }` ; listes dédupliquées et triées.
- `organizations` reste vide jusqu'à F04.
- Seul le seed minimal existe : rôle `SUPER_ADMIN` (`PLATFORM`), permission `admin:role.read`, et leur lien. Le catalogue complet est à valider (`regles-a-valider.md`).

## Données concernées
Tables `roles`, `permissions`, `role_permissions`, `user_roles` : voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| GET | `/v1/me/permissions` | connecté | faite |

Autres routes F03 : voir `../architecture/routes.md` (non codées).

## Écrans
Aucun

## Critères d'acceptation
- [x] `GET /v1/me/permissions` renvoie les rôles et permissions plateforme de l'utilisateur.
- [x] Tables et seed créés par migration, droits `SELECT, INSERT, UPDATE` pour `app_runtime`.
- [ ] Décorateur `@RequirePermission` et garde de permissions.
- [ ] Routes d'administration des rôles.
- [ ] Contrôle de périmètre par organisation (avec F04).

## Ce qu'il faut prévoir pour les fonctionnalités liées
F04 : rôles de portée `CUSTOMER` / `TECHNICIAN` via `organization_memberships.role_id`, et remplissage de `organizations` dans la réponse.
