# F06 : Back-office initial

- **Statut** : en cours (lot 1 « comptes » fait ; lots 2 « organisations » et 3 « MFA administrateur » à faire)
- **Issue(s)** : aucune (demande directe du propriétaire)
- **Dépend de** : F04, F05
- **Utilisée par / prévue pour** : F07 (gestion du catalogue), F10 (validation des techniciens), F24 (administration opérationnelle)

## Objectif
Donner à l'équipe de la plateforme les outils minimaux de gestion : retrouver un compte ou une organisation, en voir le détail, suspendre ou réactiver avec un motif tracé, et protéger les connexions administrateur par un second facteur (MFA).

## Découpage
| Lot | Contenu | Statut |
|---|---|---|
| 1 | Comptes : recherche, détail, suspension, réactivation | fait |
| 2 | Organisations : recherche, détail (établissements, membres), suspension | à faire |
| 3 | MFA TOTP des comptes ayant un rôle plateforme | à faire (décisions ouvertes, voir plus bas) |

## Règles métier (lot 1)
- **Module `admin`** : n'a pas de table ; il orchestre les services propriétaires (`users`, `auth`, `permissions`, `organizations`, `audit`) dans une même transaction.
- **Recherche** (`admin:user.read`) : `q` (1 à 100 caractères) cherché dans l'adresse e-mail, le prénom et le nom sans tenir compte de la casse ; filtre `status` (`ACTIVE`, `SUSPENDED`) ; du plus récent au plus ancien ; pagination `{ items, total }`. Le hachage du mot de passe n'est jamais renvoyé.
- **Détail** (`admin:user.read`) : profil, état de suspension (`suspended_at`, `suspension_reason`), rôles plateforme, organisations actives (nom, type, statut, rôle), sessions ouvertes.
- **Suspension** (`admin:user.suspend`) : motif obligatoire (3 à 1000 caractères, non vide). Toutes les sessions du compte sont fermées (`revocation_reason = account_suspended`) ; effet immédiat (la garde refuse ses jetons : 401 ; connexion : 403 `account_suspended`). Audité `user.suspended` avec motif, auteur et nombre de sessions fermées.
- **Garde-fous** : pas d'auto-suspension (`cannot_suspend_self`, 409) ; le dernier super-administrateur actif ne peut pas être suspendu (`last_super_admin`, 409) ; compte déjà suspendu : `user_already_suspended` (409).
- **Réactivation** (`admin:user.suspend`) : motif obligatoire ; le compte redevient `ACTIVE`, sans rouvrir de session (la personne se reconnecte). Compte non suspendu : `user_not_suspended` (409). Audité `user.reactivated`.
- **Accès transversal (RLS)** : politiques **en lecture seule** `organization_memberships_admin_select` et `organizations_admin_select`, accordées par `app.has_platform_permission('admin:user.read')` ; elles s'ajoutent aux politiques de F04, la RLS n'est jamais désactivée. Un administrateur reste un utilisateur ordinaire sur les routes `/v1/organizations/*` (404 hors de ses organisations).

## Données concernées
Aucune nouvelle table. Colonnes existantes de `users` (`status`, `suspended_at`, `suspension_reason`) et `auth_sessions` ; permissions `admin:user.read`, `admin:user.suspend` et politiques RLS (migration `f06_admin_users`). Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/admin/users` | admin:user.read | faite |
| GET | `/v1/admin/users/{id}` | admin:user.read | faite |
| POST | `/v1/admin/users/{id}/suspend` | admin:user.suspend | faite |
| POST | `/v1/admin/users/{id}/reactivate` | admin:user.suspend | faite |
| GET | `/v1/admin/organizations` | admin:organization.read | prévue (lot 2) |
| GET | `/v1/admin/organizations/{id}` | admin:organization.read | prévue (lot 2) |
| POST | `/v1/admin/organizations/{id}/suspend` | admin:organization.suspend | prévue (lot 2) |
| POST | `/v1/auth/mfa/setup` | connecté | prévue (lot 3) |
| POST | `/v1/auth/mfa/verify` | connecté | prévue (lot 3) |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Comptes (recherche, détail, suspension) | espace `(admin)`, à définir | à faire |
| Journal d'audit (F05) | espace `(admin)`, à définir | à faire |

## Critères d'acceptation
- [x] Recherche et détail réservés à `admin:user.read` ; suspension et réactivation à `admin:user.suspend` (tests e2e 401 / 403).
- [x] Le détail montre les organisations d'un compte même hors du périmètre de l'administrateur (RLS), sans ouvrir les routes d'organisation.
- [x] Une suspension ferme toutes les sessions immédiatement et bloque la connexion ; la réactivation permet de se reconnecter.
- [x] Motif obligatoire, audité ; auto-suspension et suspension du dernier super-administrateur refusées.
- [ ] Lot 2 : organisations.
- [ ] Lot 3 : MFA administrateur.
- [ ] Écrans du back-office.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- Lot 2 : `organizations.status = SUSPENDED` bloque déjà les écritures (F04) ; ajouter `admin:organization.read` / `admin:organization.suspend` et des politiques RLS de lecture sur `organizations`, `organization_memberships`, `establishments` pour `admin:organization.read`.
- Lot 3 : décisions à prendre avant de coder (voir le rapport de la PR) : bibliothèque TOTP ou implémentation RFC 6238 maison, clé de chiffrement du secret TOTP (Secret Manager, à créer par un humain dans `infra/`), codes de secours, et blocage des routes `/v1/admin/*` tant que la session n'a pas validé le second facteur.
- F10, F24 : réutiliser le module `admin` et `app.has_platform_permission()` pour l'accès transversal, avec motif obligatoire et audit.
