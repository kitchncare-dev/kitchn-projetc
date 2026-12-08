# F05 : Journal d'audit

- **Statut** : faite (les actions des fonctionnalités suivantes s'ajouteront avec elles)
- **Issue(s)** : aucune (demande directe du propriétaire)
- **Dépend de** : F04
- **Utilisée par / prévue pour** : F06 (suspensions, réactivations, MFA admin, écran du journal), F10 (validation / refus de technicien), F14 (affectation), F15 (acceptation de devis), F17 (remboursements), F24 (changements de statut, litiges)

## Objectif
Garder une trace infalsifiable des opérations sensibles (qui a fait quoi, sur quoi, quand, et pourquoi), consultable par l'administration de la plateforme. Ce n'est pas l'historique métier visible par les clients.

## Règles métier
- **Ajout seul** : l'API n'a que `INSERT, SELECT` sur `audit_logs` (ADR 0006) ; aucune ligne n'est jamais modifiée ni supprimée.
- **Écriture** : uniquement par `AuditService.record()` (module `audit`), appelé par le module qui fait l'opération, **dans sa transaction** quand elle en a une : si l'opération échoue, la trace est annulée avec elle. Pas de trace pour une opération sans effet (rôle déjà attribué, mêmes permissions, mêmes accès).
- **Auteur** : par défaut l'utilisateur de la requête ; `null` pour une tentative de connexion anonyme ou une tâche système.
- **Corrélation** : chaque réponse de l'API porte un en-tête `X-Request-Id` (repris de la requête s'il est sûr : 1 à 100 caractères `A-Z a-z 0-9 . _ : -`, sinon un UUID généré) ; il est enregistré dans `request_id`.
- **Aucun secret** : les états `before` / `after` passent par `redact()`, qui masque (`[masqué]`) tout champ dont le nom évoque un mot de passe, un jeton, un secret, une empreinte, une clé d'API, un cookie, un IBAN ou une carte.
- **Actions** (format `ressource.evenement`, contrainte `CHECK` en base ; liste dans `apps/api/src/modules/audit/audit-actions.ts`) :

| Action | Ressource | Quand | Avant / après |
|---|---|---|---|
| `auth.admin_login` | `user` | connexion réussie d'un compte ayant un rôle plateforme | après : rôles, type d'appareil |
| `auth.login_failed` | `user` | échec de connexion sur un compte **existant** (mot de passe faux, compte suspendu) ; une adresse inconnue n'est pas journalisée | après : `invalid_password` ou `account_suspended` |
| `user.suspended`, `user.reactivated` | `user` | suspension / réactivation par l'administration (F06), motif obligatoire | statut ; sessions fermées |
| `organization.suspended`, `organization.reactivated` | `organization` | suspension / réactivation d'une organisation (F06), motif obligatoire | statut |
| `auth.mfa_enabled`, `auth.mfa_failed`, `auth.mfa_recovered` | `user` | activation du second facteur ; code faux ou rejoué, phrase de secours fausse ; usage de la phrase de secours (F06) | après : motif de l'échec |
| `equipment_category.created` / `.updated`, `equipment_type.created` / `.updated` / `.attributes_updated`, `attribute_definition.created` / `.updated` | `equipment_category`, `equipment_type`, `attribute_definition` | gestion du catalogue (F07) | état avant / après |
| `organization_member.permissions_updated` | `user` | permissions déléguées à un membre (F08) | délégations avant / après |
| `equipment.moved`, `equipment.archived`, `equipment.restored` | `equipment` | déplacement (de / vers), archivage, restauration (F08) | emplacements |
| `equipment_brand.created` / `.updated` / `.equipment_types_updated` | `equipment_brand` | gestion des marques (F08) | état avant / après |
| `technician.review_started`, `.changes_requested`, `.accepted`, `.refused`, `.suspended`, `.reinstated` | `technician_profile` | décisions sur un dossier technicien (F10), motif quand il est exigé | statut avant / après |
| `technician_document.accepted`, `.rejected` ; `technician_document_type.created`, `.updated` | `technician_document`, `technician_document_type` | revue des justificatifs, configuration des types (F10) | statut ou type avant / après |
| `role.permissions_updated` | `role` | `PUT /v1/admin/roles/{id}/permissions` qui change quelque chose | permissions avant / après |
| `user_role.granted`, `user_role.revoked` | `user` | attribution / retrait d'un rôle plateforme | rôle |
| `organization_member.invited` | `organization_invitation` | invitation (ou réinvitation) | adresse, rôle |
| `organization_member.joined` | `user` | invitation acceptée (auteur : le nouveau membre) | invitation, rôle |
| `organization_member.role_changed` | `user` | changement de rôle d'un membre | rôle avant / après |
| `organization_member.revoked` | `user` | retrait d'un membre | rôle |
| `establishment.members_updated` | `establishment` | `PUT /v1/establishments/{id}/members` qui change quelque chose | membres avant / après |

- **Échecs de connexion** : chaque échec est tracé ; les « échecs répétés » se lisent en filtrant `action=auth.login_failed&resource_id=<compte>`. Aucune alerte automatique pour l'instant.
- **Consultation** : `GET /v1/admin/audit-logs`, permission `admin:audit.read` (`SUPER_ADMIN` l'a implicitement). Filtres facultatifs, combinés : `actor_user_id`, `action`, `resource_type`, `resource_id`, `organization_id`, `from` (inclus), `to` (exclu) ; tri du plus récent au plus ancien ; pagination `limit` / `offset`, réponse `{ items, total }`.
- **Row-Level Security** : seule une personne ayant `admin:audit.read` lit les lignes, même par une requête directe avec le rôle de l'API (fonction `app.has_platform_permission`). L'insertion est ouverte à l'API (une connexion échouée n'a pas d'utilisateur) et se fait sans `RETURNING`.
- **Motif** (`reason`) : prévu pour les opérations administratives qui l'exigeront (F06, F24…) ; aucune route actuelle n'en demande.
- **Durée de conservation** (R19, décision provisoire) : 1 an pour la sécurité des connexions (`auth.*`) et pour les droits et comptes (rôles, membres, suspensions) ; 5 ans pour les opérations financières et les litiges (à venir). Purge **hebdomadaire**, par le propriétaire `app` (l'API n'a pas le droit `DELETE`) : script et planification à faire (Job Cloud Run et Cloud Scheduler dans `infra/`).

## Données concernées
Table `audit_logs` (migration `f05_audit_logs`), permission `admin:audit.read`, fonction `app.has_platform_permission(text)`. Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/admin/audit-logs` | admin:audit.read | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Journal d'audit (back-office) | `/admin/journal` (A15, `../web/pages-admin.md`) | faite (2026-12-08) : filtres, détails avant/après, liens depuis les fiches A11 et A13 |

## Critères d'acceptation
- [x] La table est en ajout seul : `UPDATE` et `DELETE` refusés au rôle de l'API (test e2e).
- [x] Un non-administrateur ne lit aucune ligne, ni par l'API (403) ni directement en base (RLS, test e2e).
- [x] Attribution / retrait de rôle plateforme, changement de permissions d'un rôle, invitations, entrées, changements de rôle et retraits de membres, accès aux établissements sont audités avec auteur, organisation et `request_id`.
- [x] Connexions d'administrateur et échecs de connexion audités, sans mot de passe dans le journal.
- [x] Une opération sans effet n'écrit rien (attribution idempotente).
- [x] Filtres, tri et pagination de la consultation.
- [ ] Écran du back-office (F06).
- [x] Durée de conservation décidée (R19, provisoire).
- [ ] Purge hebdomadaire (script et planification).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- Toute nouvelle opération sensible : ajouter son action dans `audit-actions.ts` et appeler `AuditService.record(entry, tx)` dans la transaction de l'opération (importer `AuditModule`).
- F06 : suspension / réactivation de compte et d'organisation avec `reason` obligatoire ; réutiliser `app.has_platform_permission()` pour l'accès transversal du back-office ; écran de consultation ; connexion MFA des administrateurs (compléter `auth.admin_login`).
- F10, F14, F15, F17, F24 : actions listées dans `../architecture/securite.md` (validation de technicien, affectation, acceptation de devis, remboursement, changement de statut, décision de litige).
- Une tâche hors requête HTTP (F12, F14) écrira avec `actorUserId: null` ; `request_id` sera alors vide sauf si la tâche pose son propre contexte.
