# F04 : Organisations, établissements et membres

- **Statut** : faite (la notification des invitations par e-mail viendra avec le module d'e-mail )
- **Issue(s)** : aucune (demande directe du propriétaire)
- **Dépend de** : F03
- **Utilisée par / prévue pour** : F05 (audit des changements de membres), F06 (back-office), F08 (bibliothèques d'un établissement), F10 (organisation technicienne), F13 (demandes d'un établissement)

## Objectif
Un compte crée une organisation (cliente ou technicienne), en devient propriétaire, invite des membres avec un rôle, et gère les établissements (lieux d'intervention) d'une organisation cliente. Chaque membre ne voit que ce que son rôle permet.

## Règles métier
- **Compte ≠ organisation** : `POST /v1/organizations` crée l'organisation ; son créateur devient `CUSTOMER_OWNER` ou `TECHNICIAN_OWNER` selon le type.
- **Accès** : décorateur `@RequireOrganizationPermission(permission, source)` ; la garde `OrganizationAccessGuard` vérifie l'appartenance active et la permission du rôle. Non-membre, organisation archivée ou identifiant mal formé : **404** (hors périmètre) ; membre sans la permission : **403**. Organisation suspendue (F06) : lecture permise, écriture refusée (`organization_suspended`).
- **Rôles et permissions** : catalogue provisoire (R18), voir `../architecture/securite.md`. Seuls les rôles de la portée du type d'organisation sont attribuables (`role_not_allowed`, 422). Les rôles sont désignés par leur **code** (`CUSTOMER_EMPLOYEE`…).
- **Dernier propriétaire** : une organisation garde au moins un propriétaire actif (`last_owner`, 409) ; il ne peut ni se retirer ni changer son rôle s'il est le seul.
- **Invitations** (sans e-mail pour l'instant) : une adresse est invitée avec un rôle, pour 14 jours ; réinviter la même adresse remplace l'invitation. Le compte qui porte l'adresse la voit dans `GET /v1/me/invitations` et l'accepte ou la refuse ; pour tout autre compte elle est introuvable (404). Inviter un membre actif : `already_member` (409). Réponse déjà donnée : `invitation_not_pending` ; expirée : `invitation_expired` (409).
- **Organisation technicienne d'un indépendant** (F10) : un seul membre (invitation refusée, `independent_technician_single_member`) ; raison sociale, SIRET et forme juridique se modifient depuis le dossier technicien (`technician_identity_locked`, 409 ici).
- **Retrait d'un membre** : logique (daté, avec auteur) ; retire aussi ses accès aux établissements. Une nouvelle invitation acceptée le réactive, **sans** lui rendre ses accès aux établissements.
- **Établissements** : seulement pour une organisation cliente. Avec `establishment.access_all` (propriétaire), on voit tous les établissements ; sinon, seulement ceux attribués par `PUT /v1/establishments/{id}/members` (lus par `GET` sur la même adresse) (membres actifs uniquement, `not_a_member` 422). Celui qui crée un établissement sans `access_all` y a accès automatiquement.
- **Type de lieu et consignes d'accès (2026-12-10)** : chaque établissement porte un type (`kind` : restaurant, bar ou café, hôtel, cantine scolaire, cantine d'entreprise, restauration en établissement de santé, dark kitchen, traiteur, boulangerie, autre) et des consignes pour trouver le lieu (`access_instructions` : « attendre à l'accueil », « monter au 3e étage »…). Le type est porté par l'**établissement** et non par l'organisation : un groupe peut avoir des lieux de types différents, et le technicien voit le lieu. Choisis à l'inscription (étape 3, type obligatoire dans le formulaire) ou dans la fiche (R21) ; `kind` reste facultatif dans l'API pour les établissements créés avant. Le type est montré au technicien dès la proposition ; les consignes, une fois la demande acceptée.
- **Adresses vérifiées (2026-12-18, ADR 0017)** : à la saisie, des adresses sont proposées (API Adresse de l'État, `GET /v1/addresses/suggestions`). À la création et à chaque changement d'adresse d'un établissement ou d'une organisation, l'adresse est vérifiée : introuvable, elle est refusée (422 `address_not_found`, rien n'est enregistré) ; service en panne, elle est acceptée sans position.
- **Photo d'accès (2026-12-18)** : facultative, une image (JPEG, PNG, WebP, HEIC ; 10 Mo) par établissement, pour aider le technicien à trouver le lieu (entrée, accueil, porte de service). Ajoutée, remplacée ou retirée dans la fiche (R21, `establishment.update`). Elle est figée dans la demande à l'envoi, comme les consignes : le technicien affecté la voit (T13) ; la retirer ou la remplacer ne change pas les demandes déjà envoyées.
- **Archivage** : un établissement archivé est masqué des listes (sauf `include_archived=true`) et n'est plus modifiable (`establishment_archived`, 409).
- **Listes paginées** : `limit` (défaut 20, max 100) et `offset`, réponse `{ items, total }`.
- **SIRET** : 14 chiffres, unique (`siret_taken`, 409). `country_code` : 2 lettres majuscules, défaut `FR` (R13 ouverte).
- **Row-Level Security** (`../architecture/decisions/0007-row-level-security.md`) : en plus de la garde, la base elle-même ne rend que les organisations, membres, invitations et établissements du périmètre de l'utilisateur. Une invitation en attente rend l'organisation lisible par la personne invitée (son nom), pas ses membres ni ses établissements. Pour accepter, l'appartenance est créée **avant** de marquer l'invitation acceptée (la politique exige une invitation en attente).

## Données concernées
Tables `organizations`, `organization_memberships`, `organization_invitations`, `establishments`, `establishment_memberships` ; rôles et permissions d'organisation (seed). Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| POST | `/v1/organizations` | connecté | faite |
| GET | `/v1/me/organizations` | connecté | faite |
| GET | `/v1/me/invitations` | connecté | faite |
| GET | `/v1/organizations/{id}` | `organization.read` | faite |
| PATCH | `/v1/organizations/{id}` | `organization.update` | faite |
| GET | `/v1/organizations/{id}/members` | `organization.read` | faite |
| PATCH | `/v1/organizations/{id}/members/{userId}` | `organization.manage_members` | faite |
| POST | `/v1/organizations/{id}/members/{userId}/revoke` | `organization.manage_members` | faite |
| GET | `/v1/organizations/{id}/invitations` | `organization.manage_members` | faite |
| POST | `/v1/organizations/{id}/invitations` | `organization.manage_members` | faite |
| POST | `/v1/invitations/{id}/accept` | connecté (adresse invitée et vérifiée) | faite |
| POST | `/v1/invitations/{id}/decline` | connecté (adresse invitée et vérifiée) | faite |
| GET | `/v1/organizations/{id}/establishments` | `establishment.read` | faite |
| POST | `/v1/organizations/{id}/establishments` | `establishment.create` | faite |
| GET | `/v1/establishments/{id}` | `establishment.read` + accès | faite |
| PATCH | `/v1/establishments/{id}` | `establishment.update` + accès | faite |
| POST | `/v1/establishments/{id}/archive` | `establishment.update` + accès | faite |
| GET | `/v1/establishments/{id}/members` | `organization.manage_members` | faite |
| PUT | `/v1/establishments/{id}/members` | `organization.manage_members` | faite |
| PUT | `/v1/establishments/{id}/access-photo` | `establishment.update` + accès | faite (2026-12-18) |
| DELETE | `/v1/establishments/{id}/access-photo` | `establishment.update` + accès | faite (2026-12-18) |
| GET | `/v1/establishments/{id}/access-photo` | `establishment.read` + accès | faite (2026-12-18) |
| GET | `/v1/addresses/suggestions` | public (limité) | faite (2026-12-18, ADR 0017) |

`GET /v1/me/permissions` (F03) renvoie maintenant aussi les rôles et permissions par organisation.

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Création de l'organisation cliente et de son premier établissement, pendant l'inscription | `/inscription/restaurateur` (`../web/pages-communes.md`, P03) | faite |
| Établissements, organisation, membres et invitations | `/etablissements`, `/organisation` (R20, R21, R30, `../web/pages-restaurateur.md`) | faite (2026-12-07 ; accès des membres le 2026-12-08) |

## Critères d'acceptation
- [x] Création d'organisation, propriétaire automatique, rôle et permissions dans `GET /v1/me/organizations` et `GET /v1/me/permissions`.
- [x] **Isolation** : un non-membre reçoit 404 sur l'organisation, ses membres, ses invitations et ses établissements, en lecture comme en écriture (tests e2e).
- [x] Invitations : visibles et acceptables par le seul compte invité, une fois son adresse e-mail vérifiée ; rôle de mauvaise portée refusé.
- [x] Employé limité aux établissements attribués ; changement de rôle effectif immédiatement ; dernier propriétaire protégé.
- [x] Archivage, pagination, SIRET unique, organisation technicienne sans établissement.
- [x] Tests unitaires du contrôle d'accès (404 / 403, organisation suspendue ou archivée, accès aux établissements).
- [x] Row-Level Security sur les 5 tables, vérifiée directement en base avec le rôle de l'API (`test/rls.e2e-spec.ts`), et API de test connectée avec un rôle soumis à la RLS.
- [ ] Notification par e-mail des invitations (module d'e-mail).
- [x] Audit des invitations, entrées, changements de rôle, retraits de membres et accès aux établissements (F05).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F05 : écrire dans `audit_logs` les invitations, changements de rôle et retraits.
- F06 : `organizations.status = SUSPENDED` bloque déjà les écritures ; routes `/v1/admin/organizations/*`.
- F08 : les bibliothèques sont rattachées à un établissement ; réutiliser `@RequireOrganizationPermission(…, 'establishment')` ou une source « bibliothèque ».
- F11 : géocodage des établissements (`location`, PostGIS) : **fait** (à la création et au changement d'adresse, sans bloquer la saisie ; ADR 0009).
