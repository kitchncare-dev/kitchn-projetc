# Modèle de données

Base : Cloud SQL PostgreSQL 16, base `app`, **schéma `app`** (le schéma `public` n'est pas utilisé), sur réseau privé (`decisions/0005-reseau-prive-cloud-sql.md`), joignable **uniquement par l'API**.
Le schéma est décrit dans `apps/api/prisma/schema.prisma` et géré par des migrations **Prisma Migrate** (`apps/api/prisma/migrations/`), appliquées à chaque déploiement par le Cloud Run Job `my-api-migrate` avec l'utilisateur propriétaire `app` (voir `decisions/0002-migrations-prisma.md`). L'API utilise un utilisateur sans droit de structure (`decisions/0006-acces-base-moindre-privilege.md`). Terraform ne crée **aucune** table.

Ce fichier décrit les tables **actuelles** en détail et les tables **prévues** par domaine. Les colonnes des tables prévues sont indicatives : elles sont fixées dans la fiche de la fonctionnalité qui les crée, puis reportées ici dans « Tables actuelles ».

## Conventions

| Sujet | Règle |
|---|---|
| Noms | En base : anglais, `snake_case`, tables au pluriel (`establishments`), tables de liaison `<a>_<b>` (`role_permissions`). Dans Prisma : modèle au singulier en `PascalCase` et champs en `camelCase`, reliés par `@@map` / `@map` (`model ServiceRequest { createdAt DateTime @map("created_at") … @@map("service_requests") }`) |
| Clé primaire | `id uuid`, défaut `gen_random_uuid()` (Prisma : `@id @default(dbgenerated("gen_random_uuid()")) @db.Uuid`) |
| Horodatage | `created_at timestamptz not null default now()`, `updated_at timestamptz not null default now()` sur toute table (Prisma : `@db.Timestamptz(6)`, `@updatedAt`) |
| Dates | `timestamptz` pour un instant ; `date` pour une date sans heure (achat, installation) ; date approximative = `date` + `date_precision` (`DAY`, `MONTH`, `YEAR`) |
| Clés étrangères | `<entité>_id`, toujours indexées ; `ON DELETE RESTRICT` par défaut (on archive, on ne supprime pas) |
| Suppression | Logique : `archived_at timestamptz null`. Les relations historiques (demandes, interventions) restent valides après archivage |
| Statuts et énumérations | `enum` Prisma (type `ENUM` PostgreSQL), valeurs en majuscules. Ajouter une valeur est sans risque ; en retirer ou renommer une suit la règle « pas de suppression sans validation humaine » |
| Montants | `bigint` en centimes (`amount_cents`) + `currency char(3)` ; jamais de `float` ni de `numeric` pour un montant payé |
| Email | `citext` unique (insensible à la casse) |
| Géographie | PostGIS : `geography(Point, 4326)` pour une position, `geography(Polygon, 4326)` pour une zone. Prisma les déclare `Unsupported("geography(Point, 4326)")` : lecture et écriture par `$queryRaw` paramétré dans le service |
| JSONB | Seulement pour les attributs réellement variables (caractéristiques d'équipement) et les **instantanés** (copie figée d'informations au moment d'une demande) |
| Secrets | Jamais de jeton en clair : uniquement des hachages (`refresh_token_hash`) |
| Concurrence | Colonne `version integer not null default 1` sur les ressources éditées par plusieurs personnes |
| Isolation | Toute table métier porte `organization_id` (ou se rattache sans ambiguïté à une table qui le porte) et active la RLS dans sa migration, sur le modèle de `decisions/0007-row-level-security.md` |
| Droits | Chaque migration qui crée une table donne explicitement ses droits à `app_runtime` (`decisions/0006-acces-base-moindre-privilege.md`) |

Extensions à activer par migration (une seule fois, SQL ajouté à la migration Prisma) : `citext` (F02), `postgis` (F11). `gen_random_uuid()` est natif depuis PostgreSQL 13.

Règles de migration :
- Migrations compatibles avec la version précédente : on ajoute avant de supprimer.
- Aucune suppression ni aucun renommage sans validation humaine écrite dans l'issue.
- Une migration par PR quand c'est possible ; les données de référence (rôles, permissions, catégories Chaud/Froid) sont insérées par migration.

## Tables actuelles

Rôle `app_runtime` (migration F01) : sans connexion directe, `USAGE` sur le schéma `app`, sans `CREATE`.
La base de dev contient encore `table_01` et `alembic_version` (API de test) dans le schéma `public`, ignoré par Prisma : suppression ultérieure avec validation humaine.

### F02 (migration `f02_accounts_sessions`) — extension `citext` dans le schéma `app`

#### `users`
| Colonne | Type | Contraintes |
|---|---|---|
| `id` | `uuid` | clé primaire, `gen_random_uuid()` |
| `email` | `citext` | non nul, unique (insensible à la casse) |
| `email_verified_at` | `timestamptz` | nullable (F02b) |
| `password_hash` | `text` | non nul, Argon2id |
| `first_name`, `last_name` | `varchar(100)` | non nul |
| `phone` | `varchar(30)` | nullable |
| `status` | enum `user_status` (`ACTIVE`, `SUSPENDED`) | défaut `ACTIVE` ; `CHECK` : `SUSPENDED` ⇔ `suspended_at` renseigné |
| `suspended_at`, `suspension_reason` | `timestamptz`, `text` | nullable (F06) |
| `mfa_secret_encrypted` | `text` | nullable (F06) ; secret TOTP chiffré AES-256-GCM (`v1.iv.tag.données`), jamais en clair |
| `mfa_enabled_at` | `timestamptz` | nullable ; `CHECK` : renseigné ⇒ secret et phrase de secours présents |
| `mfa_last_used_step` | `integer` | nullable ; dernier pas TOTP accepté (refus du rejeu) |
| `mfa_recovery_hash` | `text` | nullable ; Argon2id de la phrase de secours ; `CHECK` : renseigné ⇒ MFA activée |
| `photo_file_id` | `uuid` | nullable, → `files`, indexée ; photo de profil d'une personne qui n'est pas technicien (celle d'un technicien est dans `technician_profiles`). Fichier rangé dans une organisation active de la personne : la RLS de `files` la rend illisible si la personne quitte cette organisation |
| `created_at`, `updated_at` | `timestamptz` | |
Droits `app_runtime` : `SELECT, INSERT, UPDATE`.

#### `auth_sessions` (une ligne par refresh token ; une session = une famille `token_family_id`)
| Colonne | Type | Contraintes |
|---|---|---|
| `id` | `uuid` | clé primaire |
| `user_id` | `uuid` | → `users`, indexée |
| `token_family_id` | `uuid` | indexée ; identifiant de session exposé (`session_id`) |
| `refresh_token_hash` | `text` | unique, SHA-256 du refresh token |
| `device_name`, `device_type` | `varchar(100)`, enum `device_type` (`WEB`, `IOS`, `ANDROID`) | |
| `user_agent` | `varchar(500)` | nullable |
| `ip_address` | `inet` | nullable, non renseignée pour l'instant |
| `session_started_at`, `absolute_expires_at`, `expires_at` | `timestamptz` | `CHECK` : `expires_at` ≤ `absolute_expires_at` |
| `last_used_at`, `rotated_at`, `revoked_at` | `timestamptz` | `rotated_at` : jeton remplacé ; `revoked_at` : session fermée |
| `revocation_reason` | `varchar(50)` | `logout`, `logout_all`, `revoked_by_user`, `password_changed`, `reuse_detected`, `account_suspended`, `mfa_recovered` |
| `mfa_verified_at` | `timestamptz` | nullable (F06) ; second facteur validé pour la session, recopié à chaque rotation |
| `created_at`, `updated_at` | `timestamptz` | |
Droits `app_runtime` : `SELECT, INSERT, UPDATE` (révocation = mise à jour).

#### `legal_documents`
`id`, `type` (enum `legal_document_type` : `TERMS`, `PRIVACY`), `version` (`varchar(50)`, unique avec `type`), `url` (nullable), `published_at`, `created_at`, `updated_at`. Version `0-provisoire` de chaque type insérée par la migration. Droits `app_runtime` : `SELECT`.

#### `user_legal_acceptances`
`id`, `user_id` → `users`, `legal_document_id` → `legal_documents` (unique ensemble), `accepted_at`, `created_at`, `updated_at`. Historique en ajout seul : droits `app_runtime` `SELECT, INSERT`.

#### `roles` (F03)
`id`, `code` (unique), `scope` (enum `role_scope` : `PLATFORM`, `CUSTOMER`, `TECHNICIAN`), `created_at`, `updated_at`. Droits `app_runtime` : `SELECT, INSERT, UPDATE`. Pas de RLS. Seed : `SUPER_ADMIN` (`PLATFORM`), qui possède **implicitement** toutes les permissions (garde de permissions) : aucun lien `role_permissions` n'est nécessaire pour lui. Rôles d'organisation (F04, catalogue provisoire R18) : `CUSTOMER_OWNER`, `CUSTOMER_MANAGER`, `CUSTOMER_EMPLOYEE` (`CUSTOMER`), `TECHNICIAN_OWNER`, `TECHNICIAN_MEMBER` (`TECHNICIAN`) ; leurs permissions sont dans `securite.md`.

#### `permissions` (F03)
`id`, `code` (unique), `description`, `created_at`, `updated_at`. Mêmes droits, pas de RLS. Seed : `admin:role.read`, `admin:role.update`, `admin:role.assign`, `admin:audit.read` (F05), `admin:user.read`, `admin:user.suspend`, `admin:organization.read`, `admin:organization.suspend` (F06), `admin:catalog.manage` (F07), `equipment.read`, `equipment.manage`, `library.manage` (F08), `admin:technician.read`, `admin:technician.verify` (F10), `admin:contact.read`, `admin:contact.manage` (page « Nous contacter », 2026-12-18) ; F04 : `organization.read`, `organization.update`, `organization.manage_members`, `establishment.read`, `establishment.create`, `establishment.update`, `establishment.access_all`.

#### `role_permissions` (F03)
Clé primaire composite (`role_id`, `permission_id`), `revoked_at` (nullable), `created_at`, `updated_at`. Une permission retirée d'un rôle garde sa ligne, datée par `revoked_at` (l'API n'a pas le droit `DELETE`) ; la remettre efface `revoked_at`. Mêmes droits, pas de RLS.

#### `user_roles` (F03)
Rôles **plateforme** d'un compte. Clé primaire composite (`user_id`, `role_id`), `granted_at`, `granted_by` (→ `users`, nullable : amorçage par script), `revoked_at`, `revoked_by` (→ `users`, nullable), `created_at`, `updated_at`. `CHECK` : `revoked_by` renseigné ⇒ `revoked_at` renseigné. Retrait logique (pas de `DELETE`) ; attributions et retraits sont aussi tracés dans `audit_logs` (F05). Mêmes droits, pas de RLS.

### F02b (migration `f03_admin_roles_f02b_password_reset`)

#### `password_reset_tokens`
`id`, `user_id` → `users` (indexée), `token_hash` (unique, SHA-256 du jeton envoyé par e-mail), `expires_at` (30 minutes ; `CHECK expires_at > created_at`), `used_at` (jeton utilisé, ou rendu caduc par une nouvelle demande), `created_at`, `updated_at`. Droits `app_runtime` : `SELECT, INSERT, UPDATE`.

### F04 (migration `f04_organizations_establishments`)
Toutes ces tables : droits `app_runtime` `SELECT, INSERT, UPDATE` (retraits et archivages = mises à jour, jamais de `DELETE`). **Row-Level Security activée** (migration `f04_row_level_security`, politiques et fonctions `app.*` décrites dans `decisions/0007-row-level-security.md`), en plus du contrôle de l'API (`OrganizationAccessGuard`). Back-office : lecture seule de `organizations` et `organization_memberships` pour `admin:user.read` (migration `f06_admin_users`) ; lecture seule de `organizations`, `organization_memberships`, `establishments` pour `admin:organization.read` ou `admin:organization.suspend`, et mise à jour de `organizations` pour `admin:organization.suspend` (migration `f06_admin_organizations`).

#### `organizations`
`id`, `type` (enum `organization_type` : `CUSTOMER`, `TECHNICIAN`), `legal_name` (`varchar(200)`), `trade_name`, `siret` (`varchar(14)`, unique **par type** (`siret`, `type`) depuis le 2026-12-23 : un CHR peut être client et technicien au même SIRET ; `CHECK` 14 chiffres), `legal_form`, `address_line1`, `address_line2`, `postal_code`, `city` (nullable), `country_code` (`char(2)`, défaut `FR`, `CHECK` 2 majuscules), `status` (enum `organization_status` : `ACTIVE`, `SUSPENDED`), `suspended_at`, `suspension_reason` (`varchar(1000)`, F06 ; `CHECK` : `SUSPENDED` ⇔ `suspended_at` renseigné, motif non vide), `created_by` → `users`, `archived_at`, `created_at`, `updated_at`. Un technicien indépendant = une organisation `TECHNICIAN` d'un seul membre (F10).

#### `organization_memberships`
`id`, `organization_id` → `organizations`, `user_id` → `users` (unique ensemble), `role_id` → `roles` (portée égale au type de l'organisation), `granted_by`, `revoked_at`, `revoked_by` (`CHECK` : `revoked_by` ⇒ `revoked_at`), `created_at`, `updated_at`. Retrait logique ; une réinvitation acceptée réactive la ligne.

#### `organization_invitations`
`id`, `organization_id`, `email` (`citext`, unique avec `organization_id` : une ligne réutilisée si l'adresse est réinvitée), `role_id`, `status` (enum `invitation_status` : `PENDING`, `ACCEPTED`, `DECLINED`, `CANCELLED` ; `CHECK` : `PENDING` ⇔ `responded_at` vide), `invited_by` → `users`, `expires_at` (14 jours), `responded_at`, `created_at`, `updated_at`.

#### `establishments`
`id`, `organization_id` → `organizations` (indexée), `name`, `address_line1`, `address_line2`, `postal_code`, `city`, `country_code` (`CHECK`), `contact_name`, `contact_phone`, `access_instructions`, `access_photo_file_id` (nullable, → `files` avec `organization_id`, indexée ; 2026-12-18 : photo pour trouver le lieu, copiée dans `service_requests.establishment_snapshot` à l'envoi), `location` (`geography(Point, 4326)`, nullable, index GiST ; F11), `geocoded_at` (F11), `archived_at`, `created_at`, `updated_at`. La position est géocodée à la création et au changement d'adresse (ADR 0017) : adresse introuvable refusée, service en panne accepté sans position. Le technicien affecté lit la photo d'accès par la politique `files_assigned_access_photo` (fonction `app.assigned_access_photo_file_ids()`, identifiants pris dans les fiches figées des demandes qui lui sont affectées).

#### `establishment_memberships`
Clé primaire (`establishment_id`, `user_id`), `granted_by`, `revoked_at`, `created_at`, `updated_at`. Accès d'un membre sans `establishment.access_all` à un établissement précis. Retirer un membre de l'organisation retire ses accès aux établissements.

### F05 (migration `f05_audit_logs`)

#### `audit_logs`
| Colonne | Type | Règles |
|---|---|---|
| `id` | `uuid` | clé primaire |
| `actor_user_id` | `uuid` | nullable (système, connexion anonyme) ; pas de clé étrangère |
| `action` | `varchar(100)` | `CHECK` format `ressource.evenement` (`^[a-z_]+\.[a-z_]+$`), indexée |
| `resource_type`, `resource_id` | `varchar(50)`, `varchar(100)` | `resource_id` nullable ; index (`resource_type`, `resource_id`) |
| `organization_id` | `uuid` | nullable ; pas de clé étrangère ; index (`organization_id`, `created_at` desc) |
| `before`, `after` | `jsonb` | nullable ; sans secret (masqués par l'API) |
| `reason` | `varchar(1000)` | nullable, `CHECK` non vide |
| `request_id` | `varchar(100)` | nullable ; en-tête `X-Request-Id` |
| `created_at` | `timestamptz` | index desc ; index (`actor_user_id`, `created_at` desc) |

Sans clé étrangère : une ligne du journal ne bloque ni ne suit aucune autre table. Droits `app_runtime` : `INSERT, SELECT` seulement (ajout seul). **RLS** : lecture si `app.has_platform_permission('admin:audit.read')` (fonction `SECURITY DEFINER` : rôle plateforme actif `SUPER_ADMIN`, ou rôle ayant la permission) ; insertion ouverte à l'API.

### F07 (migration `f07_catalog`)
Données de référence communes, sans organisation : **pas de RLS**. Droits `app_runtime` : `SELECT, INSERT, UPDATE` (désactivation et retrait logique, jamais de `DELETE`). Ajouter un type d'équipement = des lignes, jamais une migration.

#### `equipment_categories`
`id`, `parent_id` (→ `equipment_categories`, nullable pour les racines), `thermal_class` (enum `thermal_class` : `HOT`, `COLD`), `name` (`citext`, 1 à 100 caractères, unique avec `parent_id`), `position` (≥ 0), `is_active`, `created_at`, `updated_at`. Racines « Chaud » et « Froid » insérées par la migration. Déclencheur `equipment_categories_tree_check` : une sous-catégorie a la classe thermique de son parent ; ni le parent ni la classe ne changent.

#### `equipment_types`
`id`, `category_id` → `equipment_categories`, `name` (`citext`, 1 à 150 caractères, unique avec `category_id`), `description` (`varchar(1000)`, nullable), `is_active`, `created_at`, `updated_at`.

#### `equipment_attribute_definitions`
`id`, `code` (`varchar(50)`, unique, `CHECK ^[a-z][a-z0-9_]{1,49}$`), `label` (`varchar(100)`), `value_type` (enum `attribute_value_type` : `TEXT`, `NUMBER`, `BOOLEAN`, `ENUM`), `unit` (`varchar(20)`, `CHECK` : seulement pour `NUMBER`), `allowed_values` (`jsonb`, `CHECK` : tableau non vide pour `ENUM`, absent sinon), `created_at`, `updated_at`.

#### `equipment_type_attributes`
Clé primaire (`equipment_type_id`, `attribute_definition_id`), `is_required`, `position` (≥ 0), `removed_at` (retrait logique), `created_at`, `updated_at` ; index sur `attribute_definition_id`.

### F08 (migration `f08_equipment`)
Les tables d'organisation ci-dessous portent `organization_id`, ont la **RLS** (périmètre de l'organisation ; le détail des droits reste dans l'API) et des **clés étrangères composites** `(…_id, organization_id)` vers leur parent : une bibliothèque, un équipement, son historique et ses documents restent dans la même organisation. Pour cela, `establishments` et `organization_memberships` ont reçu une unicité `(id, organization_id)`. Droits `app_runtime` : `SELECT, INSERT, UPDATE`, sauf `equipment_events` et `files` (`SELECT, INSERT` : ajout seul) ; jamais de `DELETE`.

#### `equipment_brands`, `equipment_brand_types` (référence, sans RLS)
`equipment_brands` : `id`, `name` (`citext`, unique, 1 à 100 caractères), `is_active`, `created_at`, `updated_at`. `equipment_brand_types` : clé primaire (`brand_id`, `equipment_type_id`), `removed_at` (retrait logique), `created_at`, `updated_at` ; types de produits proposés pour une marque. Données de départ : 73 marques courantes en France et 170 liens ; catalogue de départ : 8 sous-catégories et 38 types (Cuisson, Laverie, Boissons chaudes ; Réfrigération, Congélation, Chambres froides, Cellules et glace, Groupes frigorifiques).

#### `organization_member_permissions`
Permissions déléguées à un membre en plus de son rôle. Clé primaire (`membership_id`, `permission_id`), `organization_id` (clé composite vers `organization_memberships`), `granted_at`, `granted_by`, `revoked_at`, `revoked_by` (→ `users`), `created_at`, `updated_at`. Retrait logique ; `CHECK revoked_by ⇒ revoked_at`. Délégable aujourd'hui : `equipment.manage`.

#### `libraries`
`id`, `organization_id`, `establishment_id` (clé composite → `establishments`), `name` (`citext`, unique par établissement, 1 à 100 caractères), `created_by` → `users`, `created_at`, `updated_at`.

#### `equipment`
| Colonne | Type | Règles |
|---|---|---|
| `id`, `organization_id`, `library_id` | `uuid` | clé composite (`library_id`, `organization_id`) → `libraries` |
| `thermal_class` | enum `thermal_class` | celle du type s'il y en a un (déclencheur `equipment_thermal_class_check`) |
| `equipment_type_id` / `custom_type_name` | `uuid` → `equipment_types` / `varchar(150)` | exactement un des deux (`CHECK`) |
| `name` | `varchar(150)` | nullable |
| `brand_id` / `custom_brand_name` | `uuid` → `equipment_brands` / `varchar(100)` | au plus un des deux |
| `model`, `serial_number` | `varchar(100)` | nullable |
| `purchase_date`, `purchase_date_precision` | `date`, enum `date_precision` (`DAY`, `MONTH`, `YEAR`) | ensemble ou absents ; `MONTH` → le 1er ; `YEAR` → le 1er janvier (`CHECK`) |
| `purchase_condition` | enum `purchase_condition` (`NEW`, `USED`) | nullable |
| `warranty_status` | enum `yes_no_unknown` | défaut `UNKNOWN` |
| `warranty_end_date` | `date` | seulement si `warranty_status = YES` (`CHECK`) |
| `power_kw` | `numeric(8,2)` | nullable, > 0 |
| `known_issues` | enum `yes_no_unknown` | défaut `UNKNOWN` |
| `issue_frequency`, `replaced_parts` | enum `issue_frequency` (`ONCE`, `SEVERAL`, `FREQUENT`), `varchar(1000)` | seulement si `known_issues = YES` (`CHECK`) |
| `description`, `location_in_establishment` | `varchar(2000)`, `varchar(200)` | nullable |
| `attributes` | `jsonb` | objet ; vide pour un type saisi (`CHECK`) ; valeurs validées par le catalogue |
| `plate_details` | `jsonb` | liste ordonnée de `{ label, value }`, 30 au plus (`CHECK`), vide par défaut ; autres informations de la plaque (F32, ADR 0030) |
| `archived_at` | `timestamptz` | archivage logique |
| `version` | `integer` | ≥ 1, contrôle de concurrence |
| `created_by` | `uuid` → `users` | |
| `created_at`, `updated_at` | `timestamptz` | index (`organization_id`, `created_at` desc) |

#### `equipment_events`
`id`, `organization_id`, `equipment_id` (clé composite → `equipment`), `event_type` (enum `equipment_event_type` : `CREATED`, `UPDATED`, `MOVED`, `ARCHIVED`, `RESTORED`, `DOCUMENT_ADDED`, `DOCUMENT_ARCHIVED`, `HISTORY_ENTRY_ADDED`, `HISTORY_ENTRY_WITHDRAWN` (F09)), `actor_user_id` (sans clé étrangère, comme l'audit), `details jsonb`, `occurred_at`, `created_at`, `updated_at`. Ajout seul.

#### `files`
`id`, `organization_id` → `organizations`, `storage_key` (unique : `org/<organisation>/<uuid>` dans le bucket privé, ADR 0008), `original_name` (`varchar(255)`, nettoyé), `mime_type`, `size_bytes` (1 octet à 10 Mo, `CHECK`), `sha256` (`CHECK` hexadécimal), `uploaded_by` → `users`, `scan_status` (enum `file_scan_status` : `NOT_SCANNED` par défaut, `CLEAN` pour une photo réécrite par l'API ou un fichier jugé sain, `INFECTED` ; ADR 0028, migration `file_scan` : `app.files_to_scan`, `app.file_scan_result`, `app.file_scan_postponed`, réservées au worker), `purged_at` (nullable, rétention des médias d'intervention, migration `media_retention`), `created_at`, `updated_at`. Ajout seul. Les médias d'intervention (pièces jointes, photos des messages et du compte rendu) déposés depuis le 2026-12-21 ont une clé `ephemeral/org/<organisation>/<uuid>` (ADR 0025). Vidéos (migration `videos`, ADR 0026) : `media_status`, `duration_ms`, `width`, `height`, `poster_storage_key`, voir « Vidéos d'intervention ».

#### `equipment_documents`
`id`, `organization_id`, `equipment_id` (clé composite → `equipment`), `file_id` (clé composite → `files`, unique), `kind` (enum `equipment_document_kind` : `PHOTO`, `SERIAL_PLATE`, `WARRANTY`, `INVOICE`, `MANUAL`, `OTHER`), `title` (`varchar(150)`, nullable), `archived_at`, `created_by` → `users`, `created_at`, `updated_at`.

### F09 (migration `f09_equipment_history`)

#### `equipment_history_entries`
Historique **technique** d'un équipement, distinct de l'historique des modifications (`equipment_events`) et du journal d'audit.
| Colonne | Type | Règles |
|---|---|---|
| `id`, `organization_id`, `equipment_id` | `uuid` | clé composite (`equipment_id`, `organization_id`) → `equipment` |
| `source` | enum `history_source` (`DECLARED`, `VERIFIED`) | défaut `DECLARED` |
| `kind` | enum `history_entry_kind` (`BREAKDOWN`, `REPAIR`, `MAINTENANCE`, `PART_REPLACEMENT`, `OTHER`) | |
| `occurred_on`, `occurred_on_precision` | `date`, enum `date_precision` | ensemble ou absents (date inconnue) ; `MONTH` → le 1er, `YEAR` → le 1er janvier (`CHECK`) |
| `description` | `varchar(2000)` | non vide |
| `replaced_parts` | `varchar(1000)` | nullable, non vide |
| `document_id` | `uuid` → `equipment_documents` | nullable ; document du même équipement (déclencheur) |
| `withdrawn_at`, `withdrawn_by` (→ `users`), `withdrawal_reason` (`varchar(500)`) | | retrait d'une déclaration : date et motif ensemble ; jamais pour `VERIFIED` (`CHECK`) |
| `created_by` | `uuid` → `users` | |
| `created_at`, `updated_at` | `timestamptz` | |

Déclencheur `equipment_history_entries_guard` : une entrée ne se réécrit pas (seul le retrait, une fois, est permis) et son document appartient au même équipement. Droits `app_runtime` : `SELECT, INSERT, UPDATE` (mise à jour limitée au retrait par le déclencheur), pas de `DELETE`. **RLS** : périmètre de l'organisation. `equipment_event_type` reçoit `HISTORY_ENTRY_ADDED` et `HISTORY_ENTRY_WITHDRAWN`.

### F10 (migration `f10_technicians`)
`organizations.technician_structure` (enum `technician_structure` : `INDEPENDENT`, `COMPANY`, `CHR` ajouté le 2026-12-23), nullable ; `CHECK` : seulement pour une organisation `TECHNICIAN`.

#### `technician_profiles`
`id`, `organization_id` → `organizations` (déclencheur : organisation `TECHNICIAN`), `user_id` → `users` (**unique** : un profil par compte), `bio` (`varchar(2000)`), `phone` (`varchar(30)`), `verification_status` (enum `technician_verification_status` : `DRAFT`, `SUBMITTED`, `IN_REVIEW`, `CHANGES_REQUESTED`, `ACCEPTED`, `REFUSED`, `SUSPENDED`), `submitted_at`, `decided_at`, `decided_by` → `users`, `decision_reason` (`varchar(1000)`, obligatoire pour `CHANGES_REQUESTED`, `REFUSED`, `SUSPENDED`), `is_available` (F11, défaut faux), `team_member` (2026-12-23, R14 : technicien ajouté par une société ou un CHR, son dossier est celui du propriétaire ; défaut faux), `left_team_at` (retrait de l'équipe ; il ne reçoit plus de demande), `created_at`, `updated_at`. Unicité (`id`, `organization_id`) pour les clés composites.

#### `technician_document_types` (référence, sans RLS)
`id`, `code` (unique, `^[A-Z][A-Z0-9_]{1,49}$`), `label`, `description`, `is_required`, `requires_expiry`, `is_active`, `position`, `created_at`, `updated_at`. Départ : `REGISTRATION` (exigé), `IDENTITY` (exigé, expiration), `INSURANCE` (exigé, expiration), `REFRIGERANT_CERTIFICATE`, `ELECTRICAL_CLEARANCE` (expiration), `OTHER`. Expiration des justificatifs exigés (R20) : calculée à la lecture, sans colonne.

#### `technician_documents`
`id`, `organization_id`, `technician_profile_id` (clé composite → `technician_profiles`), `document_type_id` → `technician_document_types`, `file_id` (clé composite → `files`, unique), `expires_on` (`date`), `status` (enum `technician_document_status` : `PENDING`, `ACCEPTED`, `REJECTED`), `reviewed_at`, `reviewed_by` → `users`, `rejection_reason` (⇔ `REJECTED`), `archived_at`, `created_by` → `users`, `created_at`, `updated_at`.

#### `technician_verifications` (ajout seul)
`id`, `organization_id`, `technician_profile_id` (clé composite), `from_status`, `to_status`, `reason`, `actor_user_id` (sans clé étrangère, comme l'audit), `created_at`, `updated_at`.

Droits `app_runtime` : `SELECT, INSERT, UPDATE` (profils, types, justificatifs), `SELECT, INSERT` (historique) ; jamais de `DELETE`. **RLS** : membres de l'organisation ; lecture par l'administration (`admin:technician.read` ou `.verify`) des dossiers, justificatifs, historiques, organisations techniciennes et fichiers de justificatifs ; décisions (`admin:technician.verify`).

### F11 (migration `f11_technician_coverage`) — extension `postgis` dans le schéma `app`
Colonnes `establishments.location` et `establishments.geocoded_at` (voir F04). Géocodage : ADR `decisions/0009-geocodage-google-maps.md`.

#### `technician_skills`
`id`, `organization_id`, `technician_profile_id` (clé composite → `technician_profiles`), `category_id` → `equipment_categories` **ou** `equipment_type_id` → `equipment_types` (`CHECK` : exactement un), `removed_at` (retrait logique), `created_at`, `updated_at`. Uniques (`technician_profile_id`, `category_id`) et (`technician_profile_id`, `equipment_type_id`).

#### `technician_service_areas` (une par profil)
Clé primaire `technician_profile_id` (clé composite → `technician_profiles`), `organization_id`, `address_line1`, `address_line2`, `postal_code`, `city`, `country_code` (`CHECK` : `FR`, R13), `department_code` (déduit du code postal), `location` (`geography(Point, 4326)`, index GiST), `radius_km` (`CHECK` 1 à 200), `department_codes` (`varchar(3)[]`, départements couverts en entier ; `CHECK` : métropole), `geocoded_at`, `created_at`, `updated_at`.

#### `technician_availability` (une par profil)
Clé primaire `technician_profile_id` (clé composite), `organization_id`, `weekly_hours` (`jsonb`, tableau de `{ weekday, start, end }` en heure de Paris ; vide = pas d'horaires fixes), `created_at`, `updated_at`. L'interrupteur reste `technician_profiles.is_available`.

#### `technician_calendar_blocks`
`id`, `organization_id`, `technician_profile_id` (clé composite), `kind` (enum `technician_calendar_block_kind` : `TIME_OFF` ; les réservations de F18 / F21 s'ajouteront), `starts_at`, `ends_at` (`CHECK` : fin après début), `reason`, `created_by` → `users`, `cancelled_at` (annulation logique), `created_at`, `updated_at`.

Droits `app_runtime` : `SELECT, INSERT, UPDATE` sur les 4 tables, jamais de `DELETE`. **RLS** : membres de l'organisation ; lecture par l'administration (`admin:technician.read` ou `.verify`). Fonction `app.find_technician_candidates(location, department_code, equipment_type_id, category_id, at, check_hours)` (`SECURITY DEFINER`, exécutable par `app_runtime`) : recherche des techniciens compatibles pour F14, ne renvoie que des identifiants et une distance ; les absences sont toujours vérifiées à `at`, les horaires seulement si `check_hours` (demande planifiée, depuis la migration `dispatch_rework`).

### F12 (migration `f12_notifications`)
Notifications et e-mails : ADR `decisions/0010-notifications-sendgrid-redis.md`.

#### `notifications`
`id`, `user_id` → `users` (destinataire), `type` (`varchar(100)`, `CHECK` : `domaine.événement` en minuscules), `title` (`varchar(200)`), `body` (`varchar(2000)`), `link` (`varchar(500)`, chemin du front, `CHECK` : commence par `/`), `data` (`jsonb`), `dedupe_key` (`varchar(200)`, unique avec `user_id` : une notification une seule fois), `read_at`, `created_at`, `updated_at`. Index (`user_id`, `created_at`).

#### `email_verification_tokens`
`id`, `user_id` → `users`, `email` (`citext`, adresse visée), `token_hash` (unique, SHA-256), `expires_at` (48 h), `used_at`, `created_at`, `updated_at`. Comme `password_reset_tokens` : sans RLS, écrite seulement par le module `auth`.

Droits `app_runtime` : `SELECT, INSERT, UPDATE` sur les 2 tables, jamais de `DELETE`. **RLS** sur `notifications` : le destinataire seul (`user_id = app.current_user_id()`), en lecture comme en écriture. Fonction `app.technician_document_deadlines()` (`SECURITY DEFINER`, exécutable par `app_runtime` seulement) : échéance de chaque justificatif exigé des techniciens acceptés (adresse et prénom pour l'e-mail), lue par la tâche quotidienne des alertes.

### F13 A (migration `f13_service_requests`)
Demandes d'intervention, fiche `../fonctionnalites/F13-demandes-intervention.md`. Types énumérés `service_request_urgency` (`URGENT`, `NORMAL`, `SCHEDULED`) et `service_request_status` (`DRAFT`, `SUBMITTED`, `CANCELLED` ; F14 ajoute `ASSIGNED`, `NO_TECHNICIAN` et `IN_PROGRESS` ; F16 ajoutera la clôture).

#### `service_requests`
`id`, `organization_id`, `establishment_id` (clé composite → `establishments`), `equipment_id` (clé composite → `equipment` : **exactement un** équipement, rangé dans l'établissement, vérifié par l'API), `urgency`, `scheduled_for` (`timestamptz`), `description` (`varchar(4000)`), `status` (défaut `DRAFT`), `equipment_snapshot` et `establishment_snapshot` (`jsonb`, copies figées à l'envoi), `submitted_at`, `cancelled_at`, `cancelled_by` → `users`, `cancel_reason` (`varchar(1000)`), `created_by` → `users`, `created_at`, `updated_at`. Unique (`id`, `organization_id`) pour les clés composites. Index (`organization_id`, `created_at DESC`), (`establishment_id`, `organization_id`), (`equipment_id`, `organization_id`) ; index unique partiel `service_requests_one_open_per_equipment` (`equipment_id`) `WHERE status NOT IN ('CANCELLED')` : une seule demande en cours par équipement (F16 y ajoutera les statuts de clôture).
Contraintes `CHECK` : description non vide ; `scheduled_for` présente **si et seulement si** `urgency = 'SCHEDULED'` ; copies présentes si et seulement si `submitted_at` l'est ; un brouillon n'a pas de `submitted_at`, tout statut autre que `DRAFT` et `CANCELLED` en a un ; `cancelled_at` si et seulement si `CANCELLED` (`cancelled_by` et `cancel_reason` seulement alors).

#### `service_request_attachments`
`id`, `organization_id`, `service_request_id` (clé composite → `service_requests`), `file_id` (clé composite → `files`, unique), `archived_at` (retrait logique), `created_by` → `users`, `created_at`, `updated_at`.

#### `service_request_status_history`
`id`, `organization_id`, `service_request_id` (clé composite → `service_requests`), `from_status` (null à la création), `to_status`, `actor_user_id` (sans clé étrangère, comme le journal d'audit ; null : système), `reason` (`varchar(1000)`), `occurred_at`, `created_at`, `updated_at`. Index (`service_request_id`, `occurred_at`).

Droits `app_runtime` : `SELECT, INSERT, UPDATE` sur `service_requests` et `service_request_attachments`, `SELECT, INSERT` sur `service_request_status_history` (ajout seul), jamais de `DELETE`. **RLS** sur les 3 tables : membres de l'organisation (`organization_id IN app.user_organization_ids()`) ; les établissements attribués et les permissions `request.*` sont contrôlés par l'API. F14 ajoute l'accès du contexte système `dispatch` (ADR 0011) et la lecture par le technicien affecté (`f14_arrival`).

### F13 B (migration `f13b_travel_fees`)
- `service_requests` : + `travel_fee_cents` (`integer`, ≥ 0), `currency` (`char(3)`), `pricing_snapshot` (`jsonb` : version du barème, zone, coefficients, bornes), posés à l'envoi ; `CHECK` : les trois ensemble, aucun sur un brouillon. Les demandes envoyées avant F13 B n'en ont pas.
- `travel_fee_settings` : barème versionné, `id`, `version` (unique, ≥ 1 ; en vigueur : la plus haute), `currency`, `base_cents`, `min_cents`, `max_cents` (`CHECK` : > 0, min ≤ max ≤ 100 000), `paris_coefficient`, `inner_suburbs_coefficient`, `outer_suburbs_coefficient`, `urgent_coefficient`, `normal_coefficient`, `scheduled_coefficient` (en %, 50 à 300), `created_by` (sans clé étrangère ; null : valeur initiale), `created_at`, `updated_at`. Version 1 insérée par la migration (35 €, 35 à 70 €, zones 100 / 120 / 140, urgences 140 / 100 / 100). Droits `app_runtime` : `SELECT, INSERT` (ajout seul) ; sans RLS (référence lue par tous, écriture contrôlée par l'API).

### F14 (migration `f14_dispatch`)
Diffusion des demandes, fiche `../fonctionnalites/F14-diffusion-matching.md` ; contexte système `dispatch` : ADR 0011 (fonction `app.current_system()`). Types énumérés `dispatch_zone` (`A`, `B`, `C`), `dispatch_round_outcome` (`ACCEPTED`, `EXPIRED`, `SUPERSEDED`, `CANCELLED`), `technician_offer_status` (`PENDING`, `ACCEPTED`, `DECLINED`, `EXPIRED`, `TAKEN`, `WITHDRAWN`), `assignment_status` (`ACTIVE`, `ENDED`), `price_increase_status` (`PROPOSED`, `ACCEPTED`, `DECLINED`) ; `service_request_status` + `ASSIGNED`, `NO_TECHNICIAN`.
- `service_requests` : + `price_increase_status`, `price_increase_percent` (1 à 100), `price_increase_proposed_at`, `price_increase_responded_at` ; `CHECK` : statut, pourcentage et date de proposition ensemble ; date de réponse si et seulement si `ACCEPTED` ou `DECLINED`. Index partiel « une demande en cours par équipement » inchangé (`ASSIGNED` et `NO_TECHNICIAN` comptent comme en cours).
- `technician_profiles` : + `is_online` (défaut `false`), `online_changed_at`.
- `dispatch_settings` : paramètres versionnés (`version` unique ≥ 1, en vigueur : la plus haute), `zone_a_km`, `zone_b_km` (1 ≤ A < B ≤ 200), `urgent_wave_minutes`, `normal_wave_minutes` (1 à 1 440), `scheduled_wave_minutes` (1 à 10 080), `scheduled_cutoff_hours` (0 à 168), `price_increase_percent` (1 à 100), `created_by` (sans clé étrangère), `created_at`, `updated_at`. Version 1 insérée par la migration : 10 km, 25 km, 10 min, 40 min, 6 h, 24 h, 15 %. Sans RLS ; droits `SELECT, INSERT` (ajout seul).
- `dispatch_rounds` : une vague, `organization_id` (client), `service_request_id` (clé composite), `number` (≥ 1, unique par demande), `zone`, `price_increased`, `travel_fee_cents`, `offer_count`, `started_at`, `ends_at` (≥ `started_at`), `closed_at` et `outcome` (ensemble). Index unique partiel `dispatch_rounds_one_open_per_request` (`closed_at IS NULL`) ; index sur `ends_at` (passage périodique).
- `technician_offers` : une proposition, `organization_id` (client), `service_request_id`, `dispatch_round_id` (clés composites), `technician_profile_id`, `technician_organization_id`, `distance_m`, `travel_fee_cents`, `status` (défaut `PENDING`), `notified`, `responded_at` (si et seulement si `ACCEPTED` ou `DECLINED`). Unique (`dispatch_round_id`, `technician_profile_id`) ; un technicien n'a qu'une proposition en attente par demande (contrôlé par la diffusion).
- `assignments` : affectation, `organization_id` (client), `service_request_id`, `offer_id` (unique), `technician_profile_id`, `technician_organization_id`, `technician_user_id` → `users`, `status` (défaut `ACTIVE`), `assigned_at`, `ended_at` (si et seulement si `ENDED`). Index unique partiel `assignments_one_active_per_request` (`status = 'ACTIVE'`) : un seul technicien par demande.

Droits `app_runtime` : `SELECT, INSERT, UPDATE` sur `dispatch_rounds`, `technician_offers`, `assignments`, jamais de `DELETE`. **RLS** : politiques `*_dispatch` (`FOR ALL` quand `app.current_system() = 'dispatch'`) sur ces trois tables, `service_requests` et `service_request_status_history`, et `FOR SELECT` sur `technician_profiles` ; lecture des vagues par l'organisation cliente ; des propositions par l'organisation du **technicien** seulement ; des affectations par les deux organisations.

### F14 suite (migration `f14_arrival`)
Départ et arrivée du technicien sur place (R05), fiche `../fonctionnalites/F14-diffusion-matching.md`. `service_request_status` + `IN_PROGRESS` (arrivée acquise).
- `dispatch_settings` : + `arrival_radius_m` (défaut 200, 50 à 2 000), `arrival_minutes` (défaut 10, 1 à 120).
- `assignments` : + `travel_started_at`, `on_site_since` (début de la présence en cours dans le rayon), `arrived_at` (début de la présence qui a validé l'arrivée), `arrival_confirmed_at` (≥ `arrived_at`), `arrival_distance_m`, `arrival_accuracy_m` (≥ 0) ; `CHECK` : `arrived_at`, `arrival_confirmed_at` et `arrival_distance_m` ensemble. Unique (`id`, `organization_id`, `technician_organization_id`) : cible des clés étrangères des tables rattachées à une affectation, qui garantissent ainsi les deux organisations sur lesquelles reposent leurs politiques RLS.
- `assignment_positions` (ajout seul) : `id`, `organization_id` (client), `assignment_id`, `technician_organization_id` (clé composite → `assignments`), `latitude`, `longitude` (`double precision`, bornées), `accuracy_m` (précision annoncée, nullable), `distance_m` (à l'établissement), `within_radius`, `created_at` (heure du serveur), `updated_at`. Positions reçues jusqu'à l'arrivée seulement : preuve du déplacement en cas de contestation (F24). Conservation : 48 h après la fin de l'intervention, puis suppression (R05 g, décidé le 2026-12-10 ; purge à développer).

Droits `app_runtime` : `SELECT, INSERT` sur `assignment_positions`. **RLS** : `assignment_positions` réservée au contexte `dispatch`. Fonctions `app.assigned_service_request_ids()` et `app.assigned_service_request_file_ids()` (`SECURITY DEFINER`) : demandes dont une organisation de l'utilisateur a l'affectation **active**, et leurs fichiers joints non retirés ; politiques `FOR SELECT` pour le technicien affecté (et sa société) sur `service_requests`, `service_request_status_history`, `service_request_attachments` et `files` (jamais d'écriture). Historique (migration `technician_history`, 2026-12-10) : fonction `app.technician_completed_requests()` (`SECURITY DEFINER`) : pour les affectations **terminées** (`COMPLETED`) de l'utilisateur courant, un résumé de la demande seulement (description, instantané de l'équipement, nom et adresse de l'établissement ; ni contact, ni consignes d'accès, ni pièces jointes).

### Refonte de la diffusion (migration `dispatch_rework`, 2026-12-10)
Fiches `../fonctionnalites/F14-diffusion-matching.md` et `F13-demandes-intervention.md`. Ajouts seulement (aucune colonne supprimée ; `is_online` n'est plus lue, sa suppression attend une validation).
- `technician_profiles` : + `online_until` (fin de la fenêtre ouverte par le bouton hors horaires), `offline_until` (pause pendant un créneau, jusqu'à sa fin).
- `dispatch_settings` : + `travel_fee_commission_percent` (défaut 0, 0 à 100).
- `dispatch_rounds` : + `generation` (≥ 1, défaut 1), `technician_fee_cents` (≥ 0).
- `technician_offers` : + `zone`, `notified_at` (implique `notified`), `technician_fee_cents` (≥ 0, montant perçu figé).
- `assignments` : + `technician_fee_cents` (≥ 0, copié de la proposition).
- `service_requests` : + `search_generation` (≥ 1, défaut 1 ; incrémentée par une relance ou une hausse acceptée), `deleted_at`, `deleted_by` (sans clé étrangère) ; `CHECK` : supprimée ⇒ `CANCELLED` et `deleted_by` renseigné.
- Reprise des données : montants perçus = frais de déplacement ; génération 2 pour les demandes dont la hausse a été acceptée ; `notified_at` = `created_at` des propositions notifiées.
- Fonction `app.technician_presence(ids uuid[], at timestamptz)` (`SECURITY DEFINER`, exécutable par `app_runtime`) : par technicien, `online`, `source` (`HOURS` ou `BUTTON`), `until`, `slot_end` ; en ligne par horaires (créneau du jour en heure de Paris, sans absence ni pause) ou par le bouton (`online_until > at`).

### Apparence du site (migration `site_appearance`, 2026-12-10)
Console, rubrique Apparence (`../web/pages-admin.md`, A43).
- `appearance_settings` : versions de l'apparence commune à tout le site (`version` unique ≥ 1, en vigueur : la plus haute), `palette` (`varchar(20)`, `CHECK` dans `cuivre`, `encre`, `inox`), `created_by` (sans clé étrangère), `created_at`, `updated_at`. Version 1 insérée par la migration : `cuivre`. Sans organisation, donc sans RLS ; droits `SELECT, INSERT` (ajout seul). Permission `admin:appearance.manage` ajoutée au catalogue.

### F15 (migration `f15_quotes`)
Diagnostic et devis, fiche `../fonctionnalites/F15-diagnostic-devis.md` ; contexte système `quotes` : ADR 0012. Types énumérés `quote_status` (`SUBMITTED`, `ACCEPTED`, `TO_SCHEDULE`, `SCHEDULED`, `REFUSED`, `EXPIRED`, `REOPENED`), `quote_line_kind` (`PART`, `LABOR`, `OTHER`). Toutes les tables portent `organization_id` (client) et `technician_organization_id`, reprises par clé étrangère composite de l'affectation, du devis ou de la version.
- `quote_settings` : délais versionnés (`version` unique ≥ 1), `decision_minutes` (1 à 240), `scheduling_hours` (1 à 720), `created_by` (sans clé étrangère), `created_at`, `updated_at`. Version 1 : 15 min, 48 h. Sans RLS ; droits `SELECT, INSERT`.
- `diagnostic_reports` (figé) : `id`, `service_request_id` (clé composite), `assignment_id` (unique ; clé composite → `assignments`), `author_id` → `users`, `cause_identified`, `findings` (`varchar(4000)`, non vide), `created_at`, `updated_at`.
- `quotes` : un par affectation (`assignment_id` unique), `service_request_id`, `technician_user_id` → `users`, `requested_by` → `users` (créateur de la demande, destinataire côté client), `status` (défaut `SUBMITTED`), `current_version` (≥ 1), `decision_deadline`, `scheduling_deadline`, `chosen_slot_id` (unique → `quote_slots`), `customer_slot_starts_at` et `customer_slot_ends_at` (créneau proposé par le restaurateur, en attente de réponse ; ensemble ou nuls, fin après le début ; migration `quote_customer_slot`), `travel_fee_included` (facturation du déplacement pour F17 : `true` compris dans le total, `false` prélevé seul, null tant que rien n'est décidé), `decided_at`, `created_at`, `updated_at`. `CHECK` : `decided_at` et `travel_fee_included` nuls si et seulement si `SUBMITTED` ; `ACCEPTED` ⇒ déplacement compris ; `chosen_slot_id` si et seulement si `SCHEDULED` ; `TO_SCHEDULE` ⇒ `scheduling_deadline`. Index (`status`, `decision_deadline`) et (`status`, `scheduling_deadline`) pour le passage périodique.
- `quote_versions` (figées) : `quote_id`, `number` (unique par devis), `immediate_available`, `note` (`varchar(2000)`), `currency`, `subtotal_cents` (HT), `vat_cents`, `total_cents` (= HT + TVA), `travel_fee_cents` (frais de la demande à l'envoi de la version), `created_by` → `users`.
- `quote_lines` : `quote_version_id`, `position` (unique par version), `kind`, `label` (`varchar(200)`), `quantity` (`numeric(10,2)`, > 0), `unit_price_cents` (HT), `vat_rate_bp` (points de base, 0 à 10 000), `total_cents` (HT, arrondi au centime).
- `quote_slots` : `quote_version_id`, `starts_at`, `ends_at` (> `starts_at`) : créneaux proposés par le technicien (R08), et celui du restaurateur une fois accepté.
- `quote_status_history` (ajout seul) : `quote_id`, `from_status`, `to_status`, `actor_user_id` (sans clé étrangère ; null : délai écoulé), `reason`, `occurred_at`.

Droits `app_runtime` : `SELECT, INSERT, UPDATE` sur `quotes` ; `SELECT, INSERT` sur les autres tables (contenu figé, historique en ajout seul) ; jamais de `DELETE`. **RLS** : lecture par l'organisation cliente et l'organisation du technicien ; création du rapport et du devis par l'organisation du technicien d'une affectation active (`app.assigned_service_request_ids()`) ; versions, lignes et créneaux par l'organisation du technicien ; mise à jour du devis par les deux organisations (décisions du client, nouvelle version du technicien ; l'API contrôle qui fait quoi) ; contexte système `quotes` sur `quotes` et `quote_status_history` (délais).


### F16 (migrations `f16_statuses`, `f16_interventions`)
Intervention, fiche `../fonctionnalites/F16-intervention-cloture.md` ; contexte système `interventions` : ADR 0014. Valeur `COMPLETED` ajoutée à `service_request_status` (demande clôturée) et `assignment_status` (affectation terminée par la clôture) ; `CHECK` des affectations : `ended_at` renseigné si et seulement si le statut n'est plus `ACTIVE`. Index `service_requests_one_open_per_equipment` recréé : demandes ni `CANCELLED` ni `COMPLETED`. Types `intervention_status` (`STARTED`, `COMPLETED`), `intervention_photo_kind` (`BEFORE`, `AFTER`).
- `quote_start_codes` (**inutilisée depuis la migration `start_codes`**, ni lue ni écrite ; suppression à valider par un humain) : un par devis (`quote_id` unique → `quotes`), `organization_id` (client), `code` (`char(6)`, chiffres), `failed_attempts` (0 à 5), `locked_at` (si et seulement si 5 erreurs), `created_at`, `updated_at`. Créé au choix du créneau ; remplacé par `renew-start-code`. **RLS** : organisation cliente seulement ; vérification par la fonction `app.check_quote_start_code(quote_id, code)` (`SECURITY DEFINER` : technicien d'une affectation active, renvoie `ok`, `invalid`, `locked` ou `missing`, compte les erreurs).
- `interventions` : une par affectation (`assignment_id` unique) et par devis (`quote_id` unique), `organization_id`, `service_request_id`, `technician_organization_id`, `technician_user_id` → `users`, `quote_version` (version figée au démarrage), `scheduled`, `status`, `started_at`, `completed_at` (si et seulement si `COMPLETED`), `work_done` (`varchar(4000)`), `back_in_service`, `remark` (`varchar(1000)`), `replaced_parts` (`jsonb`, tableau `{ label, reference, quantity }`), `reminders_sent` (≥ 0), `last_reminder_at` (si et seulement si une relance, R22, migration `f16_reminders`), `created_at`, `updated_at`. `CHECK` : terminée ⇒ `work_done` et `back_in_service` renseignés. **RLS** : lecture par les deux organisations ; création par l'organisation du technicien d'une affectation active ; mise à jour par elle tant que `STARTED`.
- `intervention_photos` : `intervention_id`, `organization_id`, `technician_organization_id`, `file_id` (unique, fichier de l'organisation du technicien), `kind`, `archived_at`, `created_by` → `users`. **RLS** : lecture par les deux organisations ; ajout et retrait par l'organisation du technicien tant que l'intervention est `STARTED` ; fichiers lus par l'organisation cliente (`files_intervention_customer`).
- `equipment_history_entries.intervention_id` (nullable, → `interventions` par (`intervention_id`, `organization_id`)) : entrée `VERIFIED` créée à la fin.

Droits `app_runtime` : `SELECT, INSERT, UPDATE` sur les trois tables ; jamais de `DELETE`. Contexte système `interventions` (`FOR ALL`) sur `interventions` (relances du worker), `service_requests`, `service_request_status_history`, `assignments`, `equipment_history_entries`.

### Code de démarrage (migration `start_codes`, 2026-12-09)
Fiches F14 (arrivée) et F16 (démarrage planifié). Type `start_check_method` (`PRESENCE`, `CODE`, `IMMEDIATE`).
- `assignment_start_codes` : un par affectation (`assignment_id` unique → `assignments`), `organization_id` (client), `code` (`char(4)`, `CHECK` 4 chiffres), `failed_attempts` (0 à 5), `locked_at` (si et seulement si 5 erreurs), `created_at`, `updated_at`. Créé à l'acceptation du technicien (contexte `dispatch`), remplacé à chaque usage réussi et par `…/start-code/renew`. Droits `app_runtime` : `SELECT, INSERT, UPDATE`. **RLS** : organisation cliente seulement (écriture limitée à ses affectations actives) ; insertion dans le contexte `dispatch`. Vérification par `app.check_assignment_start_code(assignment_id, code, next_code)` (`SECURITY DEFINER`, `EXECUTE` à `app_runtime` seul) : `ok` (code remplacé par `next_code`), `invalid`, `locked` ou `missing`.
- `assignments` : + `arrival_method` (`PRESENCE` ou `CODE`, renseigné si et seulement si `arrived_at`) ; `start_on_site_since`, `start_presence_confirmed_at` (présence avant un démarrage planifié, `CHECK` : confirmée seulement après un début). Contrainte `assignments_arrival` remplacée : la distance d'arrivée n'est plus exigée pour une arrivée par code.
- `interventions` : + `start_method` (`CODE`, `PRESENCE` ou `IMMEDIATE`, nullable pour compatibilité).
- Reprise des données : arrivées existantes `PRESENCE` ; interventions existantes `CODE` si planifiées, sinon `IMMEDIATE` ; un code pour chaque affectation active.

### Type de lieu et suppression des notifications (migration `establishment_kind_notification_deletion`, 2026-12-10)
- `establishments.kind` (`establishment_kind`, nullable) : `RESTAURANT`, `BAR_CAFE`, `HOTEL`, `SCHOOL_CANTEEN`, `COMPANY_CANTEEN`, `HEALTHCARE_CANTEEN`, `DARK_KITCHEN`, `CATERER`, `BAKERY`, `OTHER` (F04). Nullable pour les établissements existants ; le formulaire l'exige à la création.
- `notifications.deleted_at` (`timestamptz`, nullable, index) : notification supprimée par son destinataire, masquée aussitôt. Fonction `app.purge_deleted_notifications()` (`SECURITY DEFINER`, exécutable par `app_runtime`, renvoie le nombre effacé) : efface les notifications supprimées depuis plus de 2 jours ; appelée chaque nuit par la tâche `notifications-purge` du worker. `app_runtime` n'a toujours pas `DELETE` sur la table.

### Conservation des positions (migration `purge_assignment_positions`, 2026-12-13)
- Fonction `app.purge_assignment_positions()` (`SECURITY DEFINER`, exécutable par `app_runtime`, renvoie le nombre effacé) : efface les `assignment_positions` des affectations terminées (`status <> 'ACTIVE'`) depuis plus de 48 h (`ended_at`), R05 g. Appelée chaque heure par la tâche `positions-purge` du worker. `app_runtime` n'a toujours pas `DELETE` sur la table.
- `app.technician_completed_requests()` renvoie aussi le type de lieu (`place.kind`, pris dans `establishment_snapshot`) pour l'historique du technicien.

### Retard et désistement du technicien (migration `r24_technician_no_show`, 2026-12-15)
R24, fiche F14. Ajouts seulement.
- Type énuméré `assignment_end_reason` (`WITHDRAWN`, `NO_SHOW`, `CUSTOMER_CANCELLED`).
- `assignments` : + `end_reason` (`CHECK` : renseigné seulement si `ENDED`), `expected_arrival_at`, `late_since`, `late_check_at`, `late_check_distance_m` (≥ 0) ; `CHECK` : question posée ⇒ `late_since` renseigné ; retard ⇒ heure prévue renseignée. Index partiel `assignments_expected_arrival_watch` (affectations actives non arrivées, par heure prévue) pour la tâche `arrival-watch`.
- `dispatch_settings` : + `arrival_margin_minutes` (15), `arrival_margin_percent` (50), `late_reply_minutes` (10), `travel_detour_percent` (130), `travel_speed_kmh` (40), bornés par `CHECK`.
- `service_requests` : + `search_start_zone` (`dispatch_zone`, null par défaut) : zone d'ouverture de la prochaine génération (`C` après un désistement).

### Photo du technicien et favoris (migration `technician_photo_favorites`, 2026-12-18)

- `technician_profiles` : + `photo_file_id` (clé composite → `files`, organisation du technicien ; facultatif). Mise à jour scalaire seulement.
- `favorite_technicians` : `id`, `organization_id` → `organizations` (cliente), `technician_profile_id` → `technician_profiles`, `created_by` → `users`, `created_at`, `removed_at`, `removed_by` → `users` (`CHECK` : nuls ensemble). Retrait logique ; index unique partiel (`organization_id`, `technician_profile_id`) `WHERE removed_at IS NULL`. Droits `app_runtime` : `SELECT, INSERT, UPDATE`. RLS : membres de l'organisation (lecture, ajout seulement d'un technicien qui l'a servie, retrait) ; lecture par la diffusion.
- Fonctions `SECURITY DEFINER` (lecture limitée aux techniciens qui ont servi une organisation de l'utilisateur, affectation en cours ou terminée) : `organization_technician_ids(org)`, `client_technician_ids()`, `client_technician_photo_file_ids()` (politique `files_client_technician_photo`), `client_technician_card(profil, lat, lon)` (nom, photo, ville et code postal de départ, distance arrondie, nombre et moyennes des avis), `client_technician_reviews(profil, n)` (notes, date, commentaire sauf masqué ; sans auteur).

### F22 (migration `f22_messages`)
Messagerie liée à une demande, fiche `../fonctionnalites/F22-messagerie.md`. Type `message_author_side` (`CUSTOMER`, `TECHNICIAN`).
- `service_request_messages` : `organization_id` (client), `service_request_id`, `assignment_id`, `technician_organization_id`, `author_user_id` → `users`, `author_side`, `author_first_name` (`varchar(100)`, figé à l'envoi), `body` (`varchar(2000)`, nullable), `file_id` (unique, nullable → `files`, fichier de l'organisation de l'auteur), `created_at` ; pas de `updated_at` : un message n'est jamais modifié. Clés étrangères composées vers `service_requests` (`service_request_id`, `organization_id`) et `assignments` (`assignment_id`, `service_request_id`, `organization_id`, `technician_organization_id`, contrainte unique ajoutée sur `assignments`). `CHECK` : texte ou photo ; texte jamais vide ; prénom jamais vide. Index par demande et par affectation (avec `created_at`).

Droits `app_runtime` : `SELECT, INSERT` seulement (jamais modifié ni supprimé, trace pour les litiges). **RLS** : lecture par l'organisation cliente et par celle du technicien ; écriture par l'utilisateur connecté (`author_user_id = app.current_user_id()`), pour son côté (`author_side`), tant que l'affectation est `ACTIVE`. Photos lues par l'autre organisation : fonction `app.message_file_ids()` (`SECURITY DEFINER`) et politique `files_message_member`.

### Boîte d'envoi des e-mails (migration `mail_outbox`, 2026-12-19)
ADR `decisions/0024-durabilite-files-redis.md`, couche 1c.
- `outbound_emails` : chaque e-mail est écrit ici avant d'entrer dans la file Redis `mail` (la tâche ne porte que l'`id`). Colonnes : `category`, `payload` (destinataire et contenu **chiffrés**, AES-256-GCM, clé `MAIL_OUTBOX_KEY`, identifiant de la ligne lié au chiffré), `status` (enum `outbound_email_status` : `PENDING`, `SENT`, `FAILED`), `attempts`, `next_attempt_at` (essai attendu ; au-delà de 5 minutes de retard, le balayage `mail-outbox-sweep` remet l'e-mail en file), `sent_at`, `last_error` (sans adresse ni contenu), `created_at`, `updated_at`. Index `(status, next_attempt_at)`.
- Contrôles : un e-mail terminé n'a plus de contenu (`status = 'PENDING' OR payload IS NULL`), `sent_at` présent si et seulement si `SENT`, `attempts >= 0`.
- Table technique sans organisation : **pas de RLS**. Droits `app_runtime` : `SELECT, INSERT, UPDATE`, jamais `DELETE`. Fonction `app.purge_outbound_emails()` (`SECURITY DEFINER`, exécutable par `app_runtime`) : efface les e-mails terminés depuis plus de 7 jours ; appelée chaque nuit par la tâche `mail-outbox-purge` du worker.

### Rétention des médias d'intervention (migration `media_retention`, 2026-12-21)
ADR `decisions/0025-retention-medias-intervention.md`, décision du propriétaire du 2026-12-21.
- `files.purged_at` (`timestamptz`, nullable) : objet effacé du stockage à l'échéance ; la fiche reste (trace des litiges), le téléchargement répond 410 `media_expired`, les DTO portent `expired: true`.
- Échéance : `greatest(clôture, files.created_at) + 7 jours`. Clôture : dernière entrée de `service_request_status_history` vers le statut courant, s'il est `COMPLETED` ou `CANCELLED` (à défaut `cancelled_at`). Médias concernés : `service_request_attachments` (retirées comprises), `intervention_photos`, photos de `service_request_messages`. Jamais un fichier aussi référencé par `equipment_documents`, `technician_documents`, `establishments.access_photo_file_id` ou `technician_profiles.photo_file_id`.
- `app.media_retention_candidates()` : règle interne (non exécutable par `app_runtime`).
- `app.media_retention_due(p_limit)` (`SECURITY DEFINER`, exécutable par `app_runtime`) : lot des fichiers échus (identifiant, clé), les plus anciens d'abord, 1 000 au plus.
- `app.mark_media_purged(p_file_ids uuid[])` (`SECURITY DEFINER`, exécutable par `app_runtime`) : pose `purged_at` sur ceux qui sont toujours échus, renvoie le nombre marqué.
- Tâche `media-retention` du worker, chaque nuit à 3 h 50 (Paris) : efface l'objet (préfixe `ephemeral/` seulement, droit IAM conditionnel), puis marque la fiche ; un échec laisse la fiche intacte. Les médias plus anciens (clé `org/…`) sont marqués expirés sans effacement de l'objet.

### Vidéos d'intervention (migration `videos`, 2026-12-21)
ADR `decisions/0026-videos-intervention.md` (proposée). Une vidéo est une ligne de `files` (`mime_type = 'video/mp4'` une fois convertie), rattachée comme une photo : pièce jointe d'un brouillon (`service_request_attachments`) ou message (`service_request_messages.file_id`).
- `files.media_status` (enum `file_media_status` : `UPLOADING`, `PENDING`, `PROCESSING`, `READY` par défaut, `FAILED`) ; `duration_ms`, `width`, `height`, `poster_storage_key` (image d'aperçu JPEG, `<storage_key>.poster.jpg`) ; `sha256` nullable tant qu'une vidéo n'est pas convertie.
- Contrôles : taille 10 Mo au plus, sauf une vidéo (500 Mo) ; seul un MP4 peut ne pas être `READY` ; une vidéo prête a durée, largeur et hauteur.
- `video_conversions` (file de conversion) : `file_id` (clé), `source_key` (objet du bucket de dépôt), `attempts` (0 à 3), `lease_until`, `failure_reason`, `created_at`, `updated_at`. Aucun droit pour `app_runtime` : tout passe par des fonctions `SECURITY DEFINER` (exécutables par `app_runtime`) :
  - `app.video_upload_received(file, taille, source)` : `UPLOADING` → `PENDING` (l'auteur seulement), crée la ligne de conversion ;
  - `app.video_claim(bail, plafond)` : rien si `plafond` conversions sont déjà en cours (bail non expiré ; 3 dans le job, ADR 0026), sinon la vidéo en attente la plus ancienne (ou au bail expiré), `FOR UPDATE SKIP LOCKED`, tentative + 1, `PROCESSING`. Les prises sont sérialisées par un verrou consultatif. `app.video_claim(bail)`, sans plafond, reste pour la version précédente de l'application, à retirer ensuite ;
  - `app.video_ready(…)` : `READY` avec taille, empreinte, durée, dimensions et aperçu ;
  - `app.video_failed(file, raison, définitif)` : `FAILED` (source illisible ou 3e tentative), sinon reprise dans 2 minutes (`RETRY`) ;
  - `app.video_sweep()` : passe en échec les vidéos épuisées, compte celles qui attendent (balayage du worker toutes les 5 minutes, tâche `video-sweep`).
- Index partiel `files_media_pending_idx` (vidéos `PENDING` ou `PROCESSING`).
- Rétention (ADR 0025) : `app.media_retention_due` renvoie aussi `poster_storage_key` ; la vidéo et son aperçu partent ensemble.

### Pièces détachées (migration `spare_parts`, 2026-12-23, F31)
- `spare_parts` : `id`, `organization_id` (service technique d'un CHR), `created_by_id`, `name` (200), `reference` et `brand` (100, facultatifs), `equipment_type_id` (facultatif), `condition` (enum `spare_part_condition` : `NEW`, `USED`), `quantity` (0 à 100 000 depuis `spare_part_sync`), `price_cents` (facultatif, indicatif, 0 à 1 000 000 €), `description` (2 000), `photo_file_id` (fichier de la même organisation, clé composite), lieu de retrait `address_line1`, `postal_code`, `city`, `department_code`, `latitude` et `longitude` (nulles si l'adresse n'a pas été localisée, les deux ou aucune), `contact_name`, `contact_phone`, `status` (enum `spare_part_status` : `AVAILABLE` par défaut, `WITHDRAWN`), `withdrawn_at` (renseigné si et seulement si retirée), `created_at`, `updated_at`. Index : organisation, auteur, type, photo, (`status`, `updated_at`).
- Contrôles `CHECK` : valeurs (`spare_parts_values_check`), localisation (`spare_parts_location_check`), retrait (`spare_parts_withdrawn_check`).
- Fonctions `SECURITY DEFINER` (exécutables par `app_runtime`) : `app.spare_part_sellers()` (CHR visibles : organisation technicienne `CHR` active et non archivée, dossier du propriétaire accepté ; renvoie identifiant et nom) ; `app.visible_spare_part_photo_file_ids()`.
- RLS : `spare_parts_member` (membres de l'organisation, toutes opérations) ; `spare_parts_published` (lecture par tout utilisateur connecté des pièces disponibles des CHR visibles) ; sur `files`, `files_spare_part_photo` (photos de ces pièces). Droits `SELECT, INSERT, UPDATE` pour `app_runtime`, pas de `DELETE` (une pièce partie est retirée, pas supprimée).
- Permission `spare_part.manage` donnée à `TECHNICIAN_OWNER`.

### Import et synchronisation des pièces (migration `spare_part_sync`, 2026-12-23, F31, R28)
- `spare_parts.external_ref` (100, facultatif) : référence de la pièce dans le logiciel de stock du CHR, unique par organisation (`spare_parts_organization_id_external_ref_key`) ; null pour une pièce saisie à la main. La quantité accepte désormais **0** (épuisée) : la politique `spare_parts_published` et `app.visible_spare_part_photo_file_ids()` ne publient que les pièces de quantité non nulle.
- `spare_part_integrations` (une ligne par organisation, `organization_id` unique) : valeurs des pièces créées par un import (`address_line1`, `postal_code`, `city`, `department_code`, `latitude`, `longitude`, `contact_name`, `contact_phone`, `default_condition`) et jeton de synchronisation : `token_hash` (SHA-256 hexadécimal, unique), `token_hint` (4 derniers caractères), `token_created_by` → `users`, `token_created_at`, `token_last_used_at` (tous nuls sans jeton). `created_at`, `updated_at`. Contrôles : `spare_part_integrations_values_check`, `spare_part_integrations_token_check` (jeton complet ou absent, empreinte de 64 caractères hexadécimaux).
- Fonction `SECURITY DEFINER` `app.spare_part_integration_by_token(hash)` : retrouve l'organisation et le créateur d'un jeton (compte actif seulement) et note `token_last_used_at` ; exécutable par `app_runtime` seul.
- RLS : `spare_part_integrations_member` (membres de l'organisation). Droits `SELECT, INSERT, UPDATE` pour `app_runtime`, pas de `DELETE` : la révocation efface l'empreinte.

### Transversal (migration `idempotency_keys`)
En-tête `Idempotency-Key` : `api.md`, section « Idempotence et concurrence ».
- `idempotency_keys` : `id`, `user_id` → `users`, `key` (`varchar(255)`, unique par utilisateur, `^[A-Za-z0-9._:-]{1,255}$`), `method`, `path` (chemin réel de la requête), `request_hash` (SHA-256 hexadécimal : méthode, chemin, paramètres, corps, contenu du fichier), `response_status` (2xx ; null tant que la requête est en cours ou après un échec), `response_body` (`jsonb`), `locked_until` (verrou de la requête en cours, 2 min), `created_at`, `expires_at` (8 jours).

Droits `app_runtime` : `SELECT, INSERT, UPDATE`, jamais de `DELETE` : une clé expirée ou libérée est réécrite par la tentative suivante (purge des lignes expirées : à prévoir, non faite). **RLS** : l'utilisateur seul (`user_id = app.current_user_id()`), en lecture comme en écriture.

Les codes `F<XX>` renvoient à `../fonctionnalites/carte.md`.

### Identité et accès (F02, F03)

#### `users` (F02) — **créée**, voir « Tables actuelles »
| Colonne | Type | Contraintes |
|---|---|---|
| `id` | `uuid` | clé primaire |
| `email` | `citext` | non nul, unique |
| `email_verified_at` | `timestamptz` | nullable |
| `password_hash` | `text` | non nul (Argon2id) |
| `first_name`, `last_name` | `varchar(100)` | non nul |
| `phone` | `varchar(30)` | nullable |
| `status` | `text` | `ACTIVE`, `SUSPENDED` ; défaut `ACTIVE` |
| `suspended_at`, `suspension_reason` | `timestamptz`, `text` | nullable |
| `mfa_secret_encrypted` | `text` | nullable (F06) |
| `created_at`, `updated_at` | `timestamptz` | |

#### `auth_sessions` (F02) — **créée**, voir « Tables actuelles »
`id`, `user_id` → `users`, `refresh_token_hash` (unique), `token_family_id uuid`, `replaced_by_id` (nullable, → `auth_sessions`), `device_name`, `device_type` (`WEB`, `IOS`, `ANDROID`), `user_agent`, `ip_address inet`, `created_at`, `last_used_at`, `expires_at`, `revoked_at` (nullable), `revocation_reason`.

#### Autres tables F02
- `email_verification_tokens` (F12), `password_reset_tokens` : **créées**, voir « Tables actuelles ».
- `legal_documents` (type `TERMS` / `PRIVACY`, `version`, `published_at`) et `user_legal_acceptances` (`user_id`, `legal_document_id`, `accepted_at`).

#### F03 — tables **créées**, voir « Tables actuelles »
- `roles` : `code` unique (`SUPER_ADMIN`, `CUSTOMER_OWNER`…), `scope` (`PLATFORM`, `CUSTOMER`, `TECHNICIAN`).
- `permissions` : `code` unique (`quote.approve`…), `description`.
- `role_permissions` : (`role_id`, `permission_id`) unique.
- `user_roles` : rôles **plateforme** uniquement (`user_id`, `role_id`).

### Organisations et établissements (F04) — **créées**, voir « Tables actuelles »

### Audit (F05) — **créée**, voir « Tables actuelles »

### Catalogue (F07) — **créées**, voir « Tables actuelles »

### Équipements et fichiers (F08) — **créées**, voir « Tables actuelles »
Restent prévus :
- `library_members` (F19) : partage ; `library_id`, `user_id` ou `organization_id`, `role` (`OWNER`, `ADMIN`, `EDITOR`, `VIEWER`).
- `equipment_units` : **abandonnée** (R12 : une fiche = une machine physique).

### Techniciens (F10, F11 — **créées**, voir « Tables actuelles »)
- Compétences : pas de référentiel `skills` séparé, les compétences renvoient au catalogue (F07).
- Zones dessinées (`geography(Polygon, 4326)`) : écartées pour l'instant (rayon + départements, décision du 2026-12-03).
- `technician_calendar_blocks` : réservations des interventions planifiées (F18, F21) à ajouter (nouveau `kind`).
- Sociétés de réparation (`technician_structure = COMPANY`) : plusieurs `technician_profiles` dans la même organisation ; à préciser : justificatifs de société ou personnels, supervision.

### Demandes, diffusion, devis, interventions (F13 à F16, F18)
- `pricing_rules` : remplacée par `travel_fee_settings` (F13 B, **créée**).
- `service_requests` (**créée** par F13 A, voir « Tables actuelles ») : colonnes de frais ajoutées par F13 B. Pas de colonne `kind` : l'urgence `SCHEDULED` porte la planification (R04).
- `request_equipment` : **abandonnée** (un seul équipement par demande, décision du 2026-12-04 : `equipment_id` et `equipment_snapshot` sont sur `service_requests`).
- `dispatch_rounds`, `technician_offers`, `assignments`, `dispatch_settings`, `assignment_positions` (F14, **créées**, voir « Tables actuelles »).
- `diagnostic_reports`, `quotes`, `quote_versions`, `quote_lines`, `quote_slots`, `quote_status_history`, `quote_settings` (F15, **créées**) : une version n'est jamais modifiée ; une nouvelle version la remplace.
- `interventions`, `intervention_photos`, `quote_start_codes` (F16, **créées**) : compte rendu et pièces remplacées sur `interventions` (pas de tables `intervention_reports` ni `replaced_parts`).
- `appointments` (F18).

### Paiements, communication, administration (F12, F17, F22 à F25)
- `payments`, `refunds`, `commissions`, `payouts` (F17, F25), `payment_events` (webhooks reçus, unique par identifiant d'événement du prestataire : idempotence).
- `notifications` (F12, **créée**) ; `notification_preferences` (préférences par canal, à venir).
- `service_request_messages` (F22, **créée**) : pas de table `conversations`, la conversation est celle de l'affectation.
- `service_request_reviews` (F23, **créée** le 2026-12-10, migration `service_request_reviews`) : avis du restaurateur sur l'intervention clôturée. `organization_id` (client), `service_request_id` (unique : un avis par demande), `assignment_id` (unique), `technician_organization_id`, `technician_user_id` → `users` (technicien noté, pour F26), `author_user_id` → `users`, `punctuality_rating` et `competence_rating` (`smallint`, `CHECK` 1 à 5), `comment` (`varchar(1000)`, nullable, jamais vide), `created_at` ; pas de `updated_at`. Clés étrangères composées vers `service_requests` et `assignments` (comme `service_request_messages`). Droits `SELECT, INSERT`, plus `UPDATE (comment_hidden_at)` pour la modération ; RLS : lecture par l'organisation cliente et, depuis la migration `review_moderation` (2026-12-10), par l'organisation du technicien noté ; écriture par le **créateur de la demande** seulement, pour une affectation `COMPLETED` terminée depuis moins de 7 jours ; lecture et masquage par `admin:review.moderate` pour les avis signalés.
  - `comment_hidden_at` (`timestamptz`, nullable, migration `review_moderation`) : commentaire masqué par l'administration après un signalement ; l'API ne renvoie plus le texte.
- `review_reports` (F23, **créée** le 2026-12-10, migration `review_moderation`) : signalement d'un avis par le technicien. `review_id` (unique : un signalement par avis), `technician_organization_id`, `reporter_user_id` → `users`, `reason` (`varchar(1000)`, nullable, jamais vide), `resolution` (`review_report_resolution` : `KEPT`, `COMMENT_HIDDEN`, nullable), `resolved_at`, `resolved_by` → `users` (les trois renseignés ensemble, `CHECK`), `created_at`. Droits `SELECT, INSERT`, `UPDATE (resolution, resolved_at, resolved_by)`. RLS : lecture et signalement par l'organisation du technicien (signaleur = utilisateur connecté), lecture et décision par `admin:review.moderate`.
- Messagerie après la clôture (F22, migration `messages_after_completion`, 2026-12-10) : la politique d'écriture de `service_request_messages` accepte une affectation `ACTIVE` ou `COMPLETED` ; fonction `app.completed_assignment_request_creator(assignment_id)` (SECURITY DEFINER) : créateur de la demande d'une affectation clôturée de l'organisation du technicien connecté (destinataire des notifications).
- `message_reads` (F22, **créée** le 2026-12-10, migration `message_reads`) : dernière lecture de la conversation d'une demande par une personne. Clé (`service_request_id`, `user_id`), `organization_id` (organisation de la personne pour cette conversation : cliente ou du technicien), `last_read_at`. Droits `SELECT, INSERT, UPDATE` ; RLS : chacun ne lit et n'écrit que sa propre ligne, dans une organisation dont il est membre. Non lus = messages de l'autre côté postérieurs à `last_read_at`.
- `message_holds` (F22, **créée** le 2026-12-25, migration `message_holds`) : message retenu avant l'envoi. Mêmes rattachements que `service_request_messages`, `body` (présent seulement si `PENDING`, `CHECK`), `status` (`PENDING`, `RELEASED`, `BLOCKED`), `held_until`. Parti, le message garde le même identifiant. Droits `SELECT, INSERT, UPDATE`. RLS : l'auteur seul ; contexte système « messages » (worker) en lecture et mise à jour.
- `service_request_messages.withdrawn_at` (F22, 2026-12-25, migration `message_withdrawal`) : message retiré avant d'avoir été lu (texte seul, `CHECK`), masqué des deux côtés. `app_runtime` a `UPDATE` sur cette seule colonne ; RLS : l'auteur, une seule fois. Fonction `app.conversation_read_at(assignment, côté)` : dernière lecture de l'autre côté.
- `reviews` (F23), `disputes` (F24).
- `contact_messages` (F06, **créée** le 2026-12-18, migration `contact_messages`) : messages de la page publique « Nous contacter ». `name` (`varchar(120)`), `email` (`varchar(254)`, en minuscules), `subject` (`varchar(150)`), `message` (`varchar(5000)`), `handled_at` et `handled_by_id` → `users` (renseignés ensemble, `CHECK`), `created_at`. Texte jamais vide (`CHECK`). Droits `SELECT, INSERT, UPDATE` (pas de `DELETE`). RLS : insertion par n'importe qui sans `handled_*` (sans `RETURNING`), lecture par `admin:contact.read`, mise à jour par `admin:contact.manage`.
- `outbox_events` : événements métier enregistrés dans la même transaction que le changement, puis publiés vers les tâches asynchrones (voir `decisions/0003-stack-marketplace.md`).

## Historique : ne pas confondre
| Table | Contenu | Visible par |
|---|---|---|
| `equipment_events` | Historique technique d'un équipement | Client et technicien concerné |
| Statuts et transitions d'une demande (`service_request_status_history`, F13) | Historique de la commande | Client, technicien affecté, admin |
| `audit_logs` | Qui a fait quoi, pour la sécurité | Administrateurs |
