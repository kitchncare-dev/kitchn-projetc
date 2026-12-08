# F03 : Rôles, permissions et contrôle de périmètre

- **Statut** : en cours
- **Issue(s)** : #43
- **Dépend de** : F02
- **Utilisée par / prévue pour** : F04 (rôles d'organisation, remplit `organizations`), toutes les routes métier (`@RequirePermission`)

## Objectif
Savoir et contrôler ce qu'un utilisateur a le droit de faire : rôles plateforme, permissions effectives, garde de permissions sur toutes les routes, et administration des rôles. Le contrôle de périmètre par organisation vient avec F04.

## Règles métier
- **Toute route déclare son accès** : `@Public()`, `@AuthenticatedOnly()` (utilisateur connecté) ou `@RequirePermission('<code>')`. Une route sans déclaration est refusée (403) et signalée dans les journaux.
- Permission refusée : 403 `{"detail": "Accès interdit", "code": "forbidden"}`. Les droits sont relus à chaque requête : un rôle retiré prend effet immédiatement.
- **`SUPER_ADMIN`** possède implicitement toutes les permissions plateforme ; ses permissions ne se modifient pas (`role_not_editable`, 409).
- **Pas de suppression** (ADR 0006) : retirer un rôle à un utilisateur ou une permission à un rôle date la ligne (`revoked_at`, et `revoked_by` pour les rôles). Réattribuer réactive la ligne.
- Seuls les rôles de portée `PLATFORM` s'attribuent par `/v1/admin/users/{id}/roles` (`role_not_platform`, 422) ; les rôles d'organisation arrivent avec F04.
- Un administrateur ne retire pas ses propres rôles (`cannot_revoke_own_role`, 409) ; le dernier `SUPER_ADMIN` actif ne peut pas être retiré (`last_super_admin`, 409).
- **Premier super-administrateur** : script `apps/api/scripts/grant-role.mjs`, lancé par l'humain dans le Job de migration (procédure dans `../architecture/securite.md`).
- Le catalogue complet des rôles et permissions reste à valider (`regles-a-valider.md`, R18). Permissions existantes : `admin:role.read`, `admin:role.update`, `admin:role.assign`.
- Journal d'audit des changements de droits : fait avec F05 (`role.permissions_updated`, `user_role.granted`, `user_role.revoked`).

## Données concernées
Tables `roles`, `permissions`, `role_permissions`, `user_roles` : voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/me/permissions` | connecté | faite |
| GET | `/v1/admin/roles` | `admin:role.read` | faite |
| GET | `/v1/admin/permissions` | `admin:role.read` | faite |
| PUT | `/v1/admin/roles/{id}/permissions` | `admin:role.update` | faite |
| POST | `/v1/admin/users/{id}/roles` | `admin:role.assign` | faite (201, idempotent) |
| DELETE | `/v1/admin/users/{id}/roles/{roleId}` | `admin:role.assign` | faite (retrait logique) |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Rôles et permissions (lecture, modification des permissions d'un rôle) | `/admin/roles` (A14, `../web/pages-admin.md`) | faite (2026-12-08) |
| Rôles plateforme d'un compte (attribuer, retirer) | `/admin/utilisateurs/{id}` (A11) | faite (2026-12-08) |

## Critères d'acceptation
- [x] `GET /v1/me/permissions` renvoie les rôles et permissions plateforme actifs de l'utilisateur.
- [x] Décorateurs `@RequirePermission` et `@AuthenticatedOnly`, garde globale ; route sans déclaration refusée.
- [x] Routes d'administration des rôles, testées en e2e (accès refusé sans permission, effet immédiat d'une attribution ou d'un retrait).
- [x] Retrait logique daté, avec auteur ; protection du dernier super-administrateur (test unitaire).
- [ ] Contrôle de périmètre par organisation (avec F04).
- [x] Audit des changements de droits (avec F05).
- [ ] Catalogue complet des rôles et permissions (R18).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F04 : rôles de portée `CUSTOMER` / `TECHNICIAN` via `organization_memberships.role_id`, `@RequirePermission` étendu au périmètre d'organisation, et remplissage de `organizations` dans `GET /v1/me/permissions`.
- F05 : écrire dans `audit_logs` les attributions, retraits et changements de permissions.
- F06 : MFA obligatoire pour les comptes ayant un rôle plateforme.
