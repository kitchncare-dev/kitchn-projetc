# F06 : Back-office initial

- **Statut** : faite côté API (lots 1, 2 et 3) ; écrans : accès, second facteur, accueil, utilisateurs, organisations, rôles, journal, techniciens, catalogue, frais de déplacement, diffusion et délais des devis faits (2026-12-08)
- **Issue(s)** : aucune (demande directe du propriétaire)
- **Dépend de** : F04, F05
- **Utilisée par / prévue pour** : F07 (gestion du catalogue), F10 (validation des techniciens), F24 (administration opérationnelle)

## Objectif
Donner à l'équipe de la plateforme les outils minimaux de gestion : retrouver un compte ou une organisation, en voir le détail, suspendre ou réactiver avec un motif tracé, et protéger les connexions administrateur par un second facteur (MFA).

## Découpage
| Lot | Contenu | Statut |
|---|---|---|
| 1 | Comptes : recherche, détail, suspension, réactivation | fait |
| 2 | Organisations : recherche, détail (établissements, membres), suspension, réactivation | fait |
| 3 | MFA TOTP des comptes ayant un rôle plateforme, avec phrase de secours | fait (secrets Terraform : `jwt-secret`, `mfa-encryption-key`) |

## Règles métier (lot 1)
- **Module `admin`** : n'a pas de table ; il orchestre les services propriétaires (`users`, `auth`, `permissions`, `organizations`, `audit`) dans une même transaction.
- **Recherche** (`admin:user.read`) : `q` (1 à 100 caractères) cherché dans l'adresse e-mail, le prénom et le nom sans tenir compte de la casse ; filtre `status` (`ACTIVE`, `SUSPENDED`) ; du plus récent au plus ancien ; pagination `{ items, total }`. Le hachage du mot de passe n'est jamais renvoyé.
- **Détail** (`admin:user.read`) : profil, état de suspension (`suspended_at`, `suspension_reason`), rôles plateforme, organisations actives (nom, type, statut, rôle), sessions ouvertes.
- **Suspension** (`admin:user.suspend`) : motif obligatoire (3 à 1000 caractères, non vide). Toutes les sessions du compte sont fermées (`revocation_reason = account_suspended`) ; effet immédiat (la garde refuse ses jetons : 401 ; connexion : 403 `account_suspended`). Audité `user.suspended` avec motif, auteur et nombre de sessions fermées.
- **Garde-fous** : pas d'auto-suspension (`cannot_suspend_self`, 409) ; le dernier super-administrateur actif ne peut pas être suspendu (`last_super_admin`, 409) ; compte déjà suspendu : `user_already_suspended` (409).
- **Réactivation** (`admin:user.suspend`) : motif obligatoire ; le compte redevient `ACTIVE`, sans rouvrir de session (la personne se reconnecte). Compte non suspendu : `user_not_suspended` (409). Audité `user.reactivated`.
- **Accès transversal (RLS)** : politiques **en lecture seule** `organization_memberships_admin_select` et `organizations_admin_select`, accordées par `app.has_platform_permission('admin:user.read')` ; elles s'ajoutent aux politiques de F04, la RLS n'est jamais désactivée. Un administrateur reste un utilisateur ordinaire sur les routes `/v1/organizations/*` (404 hors de ses organisations).

## Règles métier (lot 2)
- **Recherche** (`admin:organization.read`) : `q` (1 à 100 caractères) cherché dans la raison sociale, le nom commercial et la ville sans tenir compte de la casse, et en début de SIRET ; filtres `type` (`CUSTOMER`, `TECHNICIAN`) et `status` (`ACTIVE`, `SUSPENDED`) ; archivées comprises (`archived_at`) ; de la plus récente à la plus ancienne ; pagination `{ items, total }`.
- **Détail** (`admin:organization.read`) : l'organisation (avec `suspended_at`, `suspension_reason`, `archived_at`, `created_by`), ses 100 premiers membres actifs et établissements (archivés compris), et leurs nombres totaux (`members_total`, `establishments_total`).
- **Suspension** (`admin:organization.suspend`) : motif obligatoire (3 à 1000 caractères). L'organisation devient `SUSPENDED` : ses membres la **lisent** encore mais toute écriture est refusée (`organization_suspended`, 403, règle de F04). Les comptes et sessions des membres ne sont pas touchés. Déjà suspendue : `organization_already_suspended` (409). Audité `organization.suspended`.
- **Réactivation** (`admin:organization.suspend`) : motif obligatoire ; route ajoutée au catalogue pour que la suspension soit réversible. Non suspendue : `organization_not_suspended` (409). Audité `organization.reactivated`.
- **Base** : `CHECK` « statut `SUSPENDED` ⇔ `suspended_at` renseigné » ; motif non vide. **RLS** : lecture seule de `organizations`, `organization_memberships` et `establishments` pour `admin:organization.read` ou `admin:organization.suspend` ; mise à jour de `organizations` pour `admin:organization.suspend` (l'API n'y change que le statut et la suspension). Un administrateur reste un utilisateur ordinaire sur `/v1/organizations/*`.

## Règles métier (lot 3 : second facteur)
- **TOTP RFC 6238** (HMAC-SHA1, 6 chiffres, pas de 30 s, tolérance d'un pas avant et après), implémenté avec `node:crypto`, **sans dépendance** (`apps/api/src/modules/auth/totp.ts`, testé sur les vecteurs de la RFC). Compatible avec les applications d'authentification courantes.
- **Où il est exigé** : toute route `@RequirePermission(...)` (routes d'administration `/v1/admin/*`). La garde vérifie d'abord la permission (`forbidden`), puis le second facteur de la **session** : non activé sur le compte → 403 `mfa_setup_required` ; activé mais pas validé pour cette session → 403 `mfa_required`. Les autres routes n'en dépendent pas.
- **Activation** : `POST /v1/auth/mfa/setup` génère un secret (160 bits) **en attente**, renvoyé une fois en base32 avec l'adresse `otpauth://` (QR code) ; refusé si déjà activé (`mfa_already_enabled`, 409). `POST /v1/auth/mfa/verify` avec un premier code valide active la MFA, valide la session et renvoie **une seule fois** la **phrase de secours** (6 groupes de 4 caractères, ≈ 117 bits, sans caractères ambigus).
- **À chaque nouvelle session** (connexion) : `POST /v1/auth/mfa/verify` avec un code valide. La validation suit la session à la rotation du refresh token. Un code déjà utilisé (ou plus ancien que le dernier accepté) est refusé (`invalid_mfa_code`, 422) ; sans secret : `mfa_not_set_up` (409). Limitation de débit des routes d'authentification.
- **Phrase de secours** (téléphone perdu) : `POST /v1/auth/mfa/recover` ; insensible à la casse, aux espaces et aux tirets. Elle **désactive** la MFA, ferme toutes les autres sessions du compte (`revocation_reason = mfa_recovered`) et ne valide pas la session : l'administrateur doit se réenrôler (nouveau secret, nouvelle phrase). Usage unique. Phrase fausse : `invalid_recovery_phrase` (422).
- **Stockage** : secret chiffré en AES-256-GCM (clé dérivée de `MFA_ENCRYPTION_KEY`, Secret Manager ; identifiant du compte lié au chiffré) ; phrase de secours hachée en Argon2id ; rien en clair. Si la clé change, les secrets existants deviennent illisibles (`mfa_secret_unreadable`, 409) : seule la phrase de secours permet de repartir.
- **État** : `GET /v1/auth/mfa` → `enabled`, `pending`, `session_verified`, `required` (le compte a un rôle plateforme), pour que le front guide l'administrateur.
- **Audit** : `auth.mfa_enabled`, `auth.mfa_failed` (code faux ou rejoué, phrase fausse), `auth.mfa_recovered`.

## Données concernées
Aucune nouvelle table. Lot 1 : colonnes existantes de `users` (`status`, `suspended_at`, `suspension_reason`) et `auth_sessions` ; permissions `admin:user.read`, `admin:user.suspend` et politiques RLS (migration `f06_admin_users`). Lot 3 : colonnes `users.mfa_secret_encrypted`, `mfa_enabled_at`, `mfa_last_used_step`, `mfa_recovery_hash` et `auth_sessions.mfa_verified_at` (migration `f06_admin_mfa`). Lot 2 : colonnes `organizations.suspended_at` et `suspension_reason` (nullable), permissions `admin:organization.read`, `admin:organization.suspend` et politiques RLS (migration `f06_admin_organizations`). Dernière activité d'un compte (2026-12-18) : `last_activity_at` dans la recherche et le détail, calculée sans nouvelle colonne (plus récent `auth_sessions.last_used_at` du compte, sessions fermées comprises : connexion ou renouvellement du jeton ; `null` si jamais connecté). Messages de contact (2026-12-18) : table `contact_messages`, permissions `admin:contact.read` et `admin:contact.manage` (migration `contact_messages`). Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/admin/users` | admin:user.read | faite |
| GET | `/v1/admin/users/{id}` | admin:user.read | faite |
| POST | `/v1/admin/users/{id}/suspend` | admin:user.suspend | faite |
| POST | `/v1/admin/users/{id}/reactivate` | admin:user.suspend | faite |
| GET | `/v1/admin/organizations` | admin:organization.read | faite |
| GET | `/v1/admin/organizations/{id}` | admin:organization.read | faite |
| POST | `/v1/admin/organizations/{id}/suspend` | admin:organization.suspend | faite |
| POST | `/v1/admin/organizations/{id}/reactivate` | admin:organization.suspend | faite |
| GET | `/v1/auth/mfa` | connecté | faite |
| POST | `/v1/auth/mfa/setup` | connecté | faite |
| POST | `/v1/auth/mfa/verify` | connecté | faite |
| POST | `/v1/auth/mfa/recover` | connecté | faite |
| POST | `/v1/contact-messages` | public | faite (2026-12-18) |
| GET | `/v1/admin/contact-messages` | admin:contact.read | faite (2026-12-18) |
| POST | `/v1/admin/contact-messages/{id}/handle` | admin:contact.manage | faite (2026-12-18) |
| POST | `/v1/admin/contact-messages/{id}/reopen` | admin:contact.manage | faite (2026-12-18) |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Comptes (recherche, détail, suspension) | `/admin/utilisateurs`, `/admin/utilisateurs/{id}` (A10, A11, `../web/pages-admin.md`) | faite (2026-12-08) |
| Organisations (recherche, détail, suspension) | `/admin/organisations`, `/admin/organisations/{id}` (A12, A13) | faite (2026-12-08) |
| Activation du second facteur (QR code, phrase de secours), saisie du code à la connexion, récupération | `/admin/securite`, `/admin/verification` (A01, A02) | faite (2026-12-08) |
| Journal d'audit (F05) | `/admin/journal` (A15) | faite (2026-12-08) |
| Messages de la page publique « Nous contacter » (P07) : à traiter, traités | `/admin/contact` (A55) | faite (2026-12-18) |
| Apparence : palette de tout le site, pour tous les visiteurs (`GET /v1/appearance` public, `GET` / `PUT /v1/admin/appearance`, `admin:appearance.manage`, versionnée et auditée `appearance_settings.updated`) | `/admin/apparence` (A43) | faite (2026-12-10) |

## Critères d'acceptation
- [x] Recherche et détail réservés à `admin:user.read` ; suspension et réactivation à `admin:user.suspend` (tests e2e 401 / 403).
- [x] Le détail montre les organisations d'un compte même hors du périmètre de l'administrateur (RLS), sans ouvrir les routes d'organisation.
- [x] Une suspension ferme toutes les sessions immédiatement et bloque la connexion ; la réactivation permet de se reconnecter.
- [x] Motif obligatoire, audité ; auto-suspension et suspension du dernier super-administrateur refusées.
- [x] Lot 2 : recherche et détail d'une organisation hors du périmètre de l'administrateur ; suspension (lecture seule pour les membres) et réactivation avec motif, auditées.
- [x] Lot 3 : routes d'administration refusées sans second facteur validé pour la session ; activation, validation par session (conservée à la rotation), refus du rejeu, phrase de secours à usage unique ; secret chiffré et phrase hachée (tests e2e et vecteurs RFC 6238).
- [x] Apparence : la palette choisie dans la console s'applique à tout le site, pour tous les visiteurs ; seule `admin:appearance.manage` la change (tests e2e 401 / 403 / 422, version et audit).
- [ ] Écrans du back-office (faits : A01 à A03, A10 à A15, A20 à A22 ; à faire : catalogue et paramètres).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- Écrans (F06, front) : s'appuyer sur `GET /v1/auth/mfa` et les codes `mfa_setup_required` / `mfa_required` pour rediriger vers l'activation ou la saisie du code ; afficher le QR code à partir de `otpauth_url` côté serveur (pas de service externe), et la phrase de secours une seule fois.
- F10, F24 : réutiliser le module `admin` et `app.has_platform_permission()` pour l'accès transversal, avec motif obligatoire et audit.
