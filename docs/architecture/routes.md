# Catalogue des routes de l'API

Toutes les routes nécessaires aux fonctionnalités de `../fonctionnalites/carte.md` (F00 à F30), dérivées de la spécification produit.
Conventions (nommage, `/v1`, actions métier en `POST /{id}/<verbe>`, erreurs, pagination) : `api.md`. Autorisations : `securite.md`.

## Lecture des colonnes

| Colonne | Valeurs | Signification |
|---|---|---|
| **F** | `F02`… | Fonctionnalité qui livre la route (`../fonctionnalites/carte.md`) |
| **Accès** | `public` | Sans authentification |
| | `connecté` | Tout utilisateur authentifié, sur ses propres données (`@AuthenticatedOnly()`) |
| | `request.read`… | Permission exigée (`securite.md`), en plus du contrôle de périmètre |
| | `organization.read`… (permission d'organisation) | Membre de l'organisation de la route, dont le rôle a la permission (`@RequireOrganizationPermission`) ; hors périmètre : 404 |
| | `admin:<permission>` | Route du back-office, réservée aux rôles plateforme ayant la permission |
| | `interne` | Appelée uniquement par la plateforme (tâches planifiées, Cloud Tasks), authentifiée par un compte de service, jamais exposée au front |
| | `webhook` | Appelée par un prestataire externe, signature vérifiée |
| **Schéma** | `OK` / `TODO` | `OK` quand les tables dont la route a besoin existent dans une migration fusionnée (`modele-donnees.md`) |
| **Implémentée** | `Yes` / `TODO` | `Yes` quand la route est codée, testée et fusionnée dans `dev` |

Règles de mise à jour :
- La PR qui crée les tables d'une route passe sa colonne **Schéma** à `OK` ; la PR qui code la route passe **Implémentée** à `Yes`.
- Une route ajoutée, renommée ou supprimée est reportée ici dans la même PR (et dans la fiche de sa fonctionnalité).
- Ce catalogue est la liste de référence ; le détail des entrées, sorties et règles de chaque route est dans la fiche `F<XX>-*.md`.

> **Téléchargement d'un fichier** (toutes les routes `…/download` et `…/photo`, ADR 0028) : 409 `file_scan_pending` tant que l'antivirus n'a pas analysé un PDF ou une photo HEIC déposé par une autre organisation (seulement si `FILE_SCANNER_URL` est posée) ; 410 `file_infected` s'il est infecté. **Dépôt** d'une photo : 422 `unreadable_photo` si elle est illisible ou dépasse 50 mégapixels.

## Routes

| F | Méthode | Route | Rôle | Accès | Schéma | Implémentée |
|---|---|---|---|---|---|---|
| **Technique** | | | | | | |
| F00 | GET | `/health` | Santé de l'API (CI, déploiement), ne dépend pas de la base | public | OK | Yes |
| F00 | GET | `/version` | Version de l'API | public | OK | Yes |
| F01 | GET | `/dbup` | Accès de l'API à la base avec ses droits réels | public | OK | Yes |
| F01 | GET | `/docs`, `/openapi.json` | Contrat OpenAPI (hors production) | public | OK | Yes |
| **F02 Comptes et authentification** | | | | | | |
| F02 | POST | `/v1/auth/register` | Créer un compte (e-mail, mot de passe, nom, acceptation des CGU) | public | OK | Yes |
| F02 | POST | `/v1/auth/login` | Se connecter : access token + refresh token, création d'une session | public | OK | Yes |
| F02 | POST | `/v1/auth/refresh` | Renouveler les jetons (rotation, détection de réutilisation) | public | OK | Yes |
| F02 | POST | `/v1/auth/logout` | Révoquer la session courante | connecté | OK | Yes |
| F02 | POST | `/v1/auth/logout-all` | Révoquer toutes les sessions de l'utilisateur | connecté | OK | Yes |
| F02 | GET | `/v1/auth/sessions` | Lister ses sessions et appareils connectés | connecté | OK | Yes |
| F02 | DELETE | `/v1/auth/sessions/{id}` | Révoquer une session précise | connecté | OK | Yes |
| F02 | POST | `/v1/auth/email-verification/request` | Renvoyer l'e-mail de vérification (envoyé aussi à l'inscription, F12) | connecté | OK | Yes |
| F02 | POST | `/v1/auth/email-verification/confirm` | Confirmer l'adresse e-mail (jeton reçu par e-mail) | public | OK | Yes |
| F02 | POST | `/v1/auth/password-reset/request` | Demander la réinitialisation du mot de passe (réponse identique si le compte n'existe pas ; lien envoyé par e-mail, F12) | public | OK | Yes |
| F02 | POST | `/v1/auth/password-reset/confirm` | Définir un nouveau mot de passe (jeton reçu par e-mail) | public | OK | Yes |
| F02 | POST | `/v1/me/password` | Changer son mot de passe (ancien mot de passe exigé) | connecté | OK | Yes |
| F02 | GET | `/v1/me` | Son profil, `has_photo` et les documents légaux à accepter (organisations et rôles ajoutés par F04 et F03) ; `provisional_account` : mot de passe provisoire à changer, seules quelques routes sont permises (403 `password_change_required` ailleurs) | connecté | OK | Yes |
| F02 | PATCH | `/v1/me` | Modifier son profil (nom, téléphone) | connecté | OK | Yes |
| F02 | PUT | `/v1/me/photo` | Déposer ou remplacer la photo de son compte (image seulement, sinon 422 `unsupported_file_type` ; 409 `organization_required` sans organisation active, `technician_photo_expected` pour un technicien, dont la photo est sur son dossier) | connecté | OK | Yes |
| F02 | DELETE | `/v1/me/photo` | Retirer la photo de son compte (sans effet s'il n'y en a pas) | connecté | OK | Yes |
| F02 | GET | `/v1/me/photo` | Lien temporaire (5 min) vers sa photo de profil : celle du dossier technicien, sinon celle du compte (404 `photo_not_found`) | connecté | OK | Yes |
| F02 | GET | `/v1/legal-documents/current` | Versions en vigueur des CGU et de la politique de confidentialité | public | OK | Yes |
| F02 | POST | `/v1/me/legal-acceptances` | Accepter une nouvelle version des CGU / de la politique | connecté | OK | Yes |
| **F03 Rôles, permissions et périmètre** | | | | | | |
| F03 | GET | `/v1/me/permissions` | Rôles et permissions effectives : plateforme et par organisation (`{platform, organizations:[{organization_id, roles, permissions}]}`) | connecté | OK | Yes |
| F03 | GET | `/v1/admin/roles` | Lister les rôles et leurs permissions | admin:role.read | OK | Yes |
| F03 | GET | `/v1/admin/permissions` | Lister les permissions | admin:role.read | OK | Yes |
| F03 | PUT | `/v1/admin/roles/{id}/permissions` | Définir les permissions d'un rôle (auteur et date conservés ; audité) | admin:role.update | OK | Yes |
| F03 | POST | `/v1/admin/users/{id}/roles` | Donner un rôle plateforme à un utilisateur (auteur et date conservés ; audité) | admin:role.assign | OK | Yes |
| F03 | DELETE | `/v1/admin/users/{id}/roles/{roleId}` | Retirer un rôle plateforme (auteur et date conservés ; audité) | admin:role.assign | OK | Yes |
| **F04 Organisations, établissements et membres** | | | | | | |
| F04 | POST | `/v1/organizations` | Créer une organisation (cliente ou technicienne), le créateur en devient propriétaire | connecté | OK | Yes |
| F04 | GET | `/v1/me/organizations` | Ses organisations et son rôle dans chacune | connecté | OK | Yes |
| F04 | GET | `/v1/organizations/{id}` | Détail d'une organisation | organization.read | OK | Yes |
| F04 | PATCH | `/v1/organizations/{id}` | Modifier les informations administratives | organization.update | OK | Yes |
| F04 | GET | `/v1/organizations/{id}/members` | Lister les membres | organization.read | OK | Yes |
| F04 | POST | `/v1/organizations/{id}/invitations` | Inviter une adresse e-mail avec un rôle (code), valable 14 jours ; e-mail de notification à brancher | organization.manage_members | OK | Yes |
| F04 | GET | `/v1/organizations/{id}/invitations` | Invitations en attente de l'organisation | organization.manage_members | OK | Yes |
| F04 | GET | `/v1/me/invitations` | Invitations en attente adressées à son adresse e-mail | connecté | OK | Yes |
| F04 | POST | `/v1/invitations/{id}/accept` | Accepter une invitation adressée à son adresse e-mail (devient membre avec le rôle prévu) ; adresse vérifiée exigée (403 `email_not_verified`) | connecté | OK | Yes |
| F04 | POST | `/v1/invitations/{id}/decline` | Refuser une invitation adressée à son adresse e-mail ; adresse vérifiée exigée | connecté | OK | Yes |
| F04 | PATCH | `/v1/organizations/{id}/members/{userId}` | Changer le rôle d'un membre (audité) | organization.manage_members | OK | Yes |
| F04 | POST | `/v1/organizations/{id}/members/{userId}/revoke` | Retirer un membre (audité) | organization.manage_members | OK | Yes |
| F04 | GET | `/v1/organizations/{id}/establishments` | Lister les établissements (tous avec `establishment.access_all`, sinon ceux attribués ; `include_archived`) | establishment.read | OK | Yes |
| F04 | POST | `/v1/organizations/{id}/establishments` | Créer un établissement (organisation cliente uniquement) | establishment.create | OK | Yes |
| F04 | GET | `/v1/establishments/{id}` | Détail d'un établissement | establishment.read | OK | Yes |
| F04 | PATCH | `/v1/establishments/{id}` | Modifier un établissement | establishment.update | OK | Yes |
| F04 | POST | `/v1/establishments/{id}/archive` | Archiver un établissement | establishment.update | OK | Yes |
| F04 | GET | `/v1/establishments/{id}/members` | Membres à qui l'établissement est attribué (`user_ids`) | organization.manage_members | OK | Yes |
| F04 | PUT | `/v1/establishments/{id}/members` | Définir les membres ayant accès à l'établissement | organization.manage_members | OK | Yes |
| F04 | PUT | `/v1/establishments/{id}/access-photo` | Ajouter ou remplacer la photo d'accès (multipart `file`, image, 10 Mo) | establishment.update | OK | Yes |
| F04 | DELETE | `/v1/establishments/{id}/access-photo` | Retirer la photo d'accès (les demandes envoyées la gardent) | establishment.update | OK | Yes |
| F04 | GET | `/v1/establishments/{id}/access-photo` | Lien temporaire (5 minutes) vers la photo d'accès | establishment.read | OK | Yes |
| F04 | GET | `/v1/addresses/suggestions?q=&limit=` | Adresses proposées pendant la saisie (API Adresse de l'État, ADR 0017) ; 3 à 200 caractères, 5 au plus | public | OK | Yes |
| **F05 Journal d'audit** | | | | | | |
| F05 | GET | `/v1/admin/audit-logs` | Consulter le journal (filtres : auteur, action, ressource, organisation, dates) | admin:audit.read | OK | Yes |
| **F06 Back-office initial** | | | | | | |
| F06 | GET | `/v1/auth/mfa` | État du second facteur (compte, session en cours, exigé ou non) | connecté | OK | Yes |
| F06 | POST | `/v1/auth/mfa/setup` | Générer le secret TOTP d'un compte administrateur | connecté | OK | Yes |
| F06 | POST | `/v1/auth/mfa/verify` | Valider le code TOTP (activation avec phrase de secours, puis à chaque connexion admin) | connecté | OK | Yes |
| F06 | POST | `/v1/auth/mfa/recover` | Utiliser la phrase de secours (désactive la MFA, ferme les autres sessions, audité) | connecté | OK | Yes |
| F06 | GET | `/v1/admin/users` | Rechercher des utilisateurs (avec `last_activity_at` : dernière connexion ou dernier renouvellement de session) | admin:user.read | OK | Yes |
| F06 | GET | `/v1/admin/users/{id}` | Détail d'un utilisateur (organisations, sessions, rôles) | admin:user.read | OK | Yes |
| F06 | POST | `/v1/admin/users/{id}/suspend` | Suspendre un compte, révoque ses sessions (motif obligatoire, audité) | admin:user.suspend | OK | Yes |
| F06 | POST | `/v1/admin/users/{id}/reactivate` | Réactiver un compte (motif, audité) | admin:user.suspend | OK | Yes |
| F06 | POST | `/v1/contact-messages` | Page « Nous contacter » : déposer un message sans compte (204 ; limité comme la connexion) | public | OK | Yes |
| F29 | GET | `/v1/admin/kpis` | Indicateurs du mois (`month` AAAA-MM, heure de Paris ; mois en cours par défaut) : demandes, délais médians, montants engagés, qualité, mois précédent et état actuel | admin:analytics.read | OK | Yes |
| F06 | GET | `/v1/admin/contact-messages` | Messages de contact (`status` OPEN ou HANDLED, paginés, `open_count`) | admin:contact.read | OK | Yes |
| F06 | POST | `/v1/admin/contact-messages/{id}/handle` | Marquer un message traité (idempotent) | admin:contact.manage | OK | Yes |
| F06 | POST | `/v1/admin/contact-messages/{id}/reopen` | Remettre un message à traiter | admin:contact.manage | OK | Yes |
| F06 | GET | `/v1/admin/organizations` | Rechercher des organisations | admin:organization.read | OK | Yes |
| F06 | GET | `/v1/admin/organizations/{id}` | Détail d'une organisation, ses établissements et membres | admin:organization.read | OK | Yes |
| F06 | POST | `/v1/admin/organizations/{id}/suspend` | Suspendre une organisation (motif, audité) | admin:organization.suspend | OK | Yes |
| F06 | POST | `/v1/admin/organizations/{id}/reactivate` | Réactiver une organisation (motif, audité) | admin:organization.suspend | OK | Yes |
| **F07 Catalogue Chaud / Froid** | | | | | | |
| F07 | GET | `/v1/catalog/categories` | Arborescence des catégories actives (Chaud, Froid, sous-catégories) | connecté | OK | Yes |
| F07 | GET | `/v1/catalog/equipment-types` | Types d'équipements actifs (filtres : catégorie et sous-catégories, Chaud / Froid, recherche) | connecté | OK | Yes |
| F07 | GET | `/v1/catalog/equipment-types/{id}` | Détail d'un type et de ses caractéristiques attendues (lisible même désactivé) | connecté | OK | Yes |
| F07 | GET | `/v1/admin/catalog/categories` | Toutes les catégories, désactivées comprises | admin:catalog.manage | OK | Yes |
| F07 | POST | `/v1/admin/catalog/categories` | Créer une sous-catégorie (classe thermique héritée) | admin:catalog.manage | OK | Yes |
| F07 | PATCH | `/v1/admin/catalog/categories/{id}` | Renommer, ordonner, désactiver une sous-catégorie | admin:catalog.manage | OK | Yes |
| F07 | GET | `/v1/admin/catalog/equipment-types` | Tous les types, désactivés compris (filtre `is_active`) | admin:catalog.manage | OK | Yes |
| F07 | POST | `/v1/admin/catalog/equipment-types` | Créer un type d'équipement | admin:catalog.manage | OK | Yes |
| F07 | PATCH | `/v1/admin/catalog/equipment-types/{id}` | Modifier, déplacer (même classe thermique) ou désactiver un type | admin:catalog.manage | OK | Yes |
| F07 | GET | `/v1/admin/catalog/attribute-definitions` | Lister les caractéristiques dynamiques | admin:catalog.manage | OK | Yes |
| F07 | POST | `/v1/admin/catalog/attribute-definitions` | Créer une caractéristique (puissance, capacité…) | admin:catalog.manage | OK | Yes |
| F07 | PATCH | `/v1/admin/catalog/attribute-definitions/{id}` | Modifier libellé, unité, valeurs permises (code et type figés) | admin:catalog.manage | OK | Yes |
| F07 | PUT | `/v1/admin/catalog/equipment-types/{id}/attributes` | Définir les caractéristiques d'un type (obligatoires, ordre) | admin:catalog.manage | OK | Yes |
| **F08 Bibliothèques, équipements, photos et documents** | | | | | | |
| F08 | GET | `/v1/establishments/{id}/libraries` | Bibliothèques d'un établissement | equipment.read | OK | Yes |
| F08 | POST | `/v1/establishments/{id}/libraries` | Créer une bibliothèque (`Idempotency-Key`) | library.manage | OK | Yes |
| F08 | GET | `/v1/organizations/{id}/libraries` | Bibliothèques des établissements accessibles (destination d'un déplacement) | equipment.read | OK | Yes |
| F08 | GET | `/v1/libraries/{id}` | Détail d'une bibliothèque | equipment.read | OK | Yes |
| F08 | PATCH | `/v1/libraries/{id}` | Renommer une bibliothèque | library.manage | OK | Yes |
| F08 | GET | `/v1/organizations/{id}/equipment` | Rechercher les équipements (établissement, bibliothèque, Chaud / Froid, catégorie, type, marque, garantie, texte, archivés ; `sort` : `RECENT` par défaut ou `MOST_REQUESTED`, le plus de demandes d'intervention d'abord) | equipment.read | OK | Yes |
| F08 | POST | `/v1/libraries/{id}/equipment` | Ajouter un équipement (type du catalogue ou saisi, marque de la liste ou saisie) (`Idempotency-Key`) | equipment.manage | OK | Yes |
| F08 | POST | `/v1/libraries/{id}/equipment/batch` | Ajouter plusieurs appareils identiques (quantité, une fiche par machine) (`Idempotency-Key`) | equipment.manage | OK | Yes |
| F08 | GET | `/v1/equipment/{id}` | Fiche d'un équipement (avec `allowed_actions`) | equipment.read | OK | Yes |
| F08 | PATCH | `/v1/equipment/{id}` | Modifier une fiche (contrôle de `version`) | equipment.manage | OK | Yes |
| F08 | POST | `/v1/equipment/{id}/move` | Déplacer vers une autre bibliothèque de l'organisation (autre site possible, audité) | equipment.manage | OK | Yes |
| F08 | POST | `/v1/equipment/{id}/archive` | Archiver un équipement (historique conservé, audité) | equipment.manage | OK | Yes |
| F08 | POST | `/v1/equipment/{id}/restore` | Restaurer un équipement archivé (audité) | equipment.manage | OK | Yes |
| F08 | GET | `/v1/equipment/{id}/events` | Historique (création, modifications, déplacements, archivage, documents) | equipment.read | OK | Yes |
| F08 | GET | `/v1/equipment/{id}/documents` | Photos et documents d'un équipement | equipment.read | OK | Yes |
| F08 | POST | `/v1/equipment/{id}/documents` | Ajouter une photo ou un document (multipart, type réel, 10 Mo) (`Idempotency-Key`) | equipment.manage | OK | Yes |
| F08 | GET | `/v1/equipment-documents/{id}/download` | Lien temporaire de lecture (5 minutes) | equipment.read | OK | Yes |
| F08 | POST | `/v1/equipment-documents/{id}/archive` | Archiver un document (fichier conservé) | equipment.manage | OK | Yes |
| F08 | GET | `/v1/organizations/{id}/members/{userId}/permissions` | Permissions d'un membre (rôle, délégations, délégables) | organization.read | OK | Yes |
| F08 | PUT | `/v1/organizations/{id}/members/{userId}/permissions` | Déléguer des permissions à un membre (ex. `equipment.manage`, audité) | organization.manage_members | OK | Yes |
| F08 | GET | `/v1/catalog/brands` | Marques proposées (suggestions, éventuellement pour un type) | connecté | OK | Yes |
| F08 | GET | `/v1/admin/catalog/brands` | Marques, désactivées comprises, avec leurs types de produits | admin:catalog.manage | OK | Yes |
| F08 | POST | `/v1/admin/catalog/brands` | Ajouter une marque (auditée) | admin:catalog.manage | OK | Yes |
| F08 | PATCH | `/v1/admin/catalog/brands/{id}` | Renommer ou désactiver une marque (auditée) | admin:catalog.manage | OK | Yes |
| F08 | PUT | `/v1/admin/catalog/brands/{id}/equipment-types` | Types de produits d'une marque (auditée) | admin:catalog.manage | OK | Yes |
| **F09 Historique technique des équipements** | | | | | | |
| F09 | GET | `/v1/equipment/{id}/history` | Historique technique (déclaré / vérifié), du plus récent au plus ancien ; filtres `source`, `kind`, `include_withdrawn` | equipment.read | OK | Yes |
| F09 | POST | `/v1/equipment/{id}/history` | Déclarer une panne, réparation, entretien ou pièce changée (date approximative ou inconnue, document joint) (`Idempotency-Key`) | equipment.manage | OK | Yes |
| F09 | POST | `/v1/equipment/{id}/history/{entryId}/withdraw` | Retirer une déclaration erronée (motif conservé ; une entrée vérifiée ne se retire pas) | equipment.manage | OK | Yes |
| **F10 Inscription et validation des techniciens** | | | | | | |
| F10 | GET | `/v1/technician-document-types` | Types de justificatifs demandés | connecté | OK | Yes |
| F10 | POST | `/v1/me/technician-profile` | S'inscrire comme technicien (SIRET obligatoire ; `structure` : `INDEPENDENT` par défaut, `COMPANY`, `CHR`) : organisation + dossier en brouillon | connecté | OK | Yes |
| F10 | GET | `/v1/organizations/{id}/technicians` | Équipe (société, CHR) : techniciens, en ligne, missions en cours, compte provisoire | technician.manage | OK | Yes |
| F10 | POST | `/v1/organizations/{id}/technicians` | Ajouter un technicien : crée son compte, mot de passe provisoire renvoyé une seule fois (409 `email_taken`, `independent_technician_single_member`, `technician_dossier_closed`) ; sans `Idempotency-Key` | technician.manage | OK | Yes |
| F10 | POST | `/v1/organizations/{id}/technicians/{profileId}/temporary-password` | Nouveau mot de passe provisoire, tant qu'il n'a pas été changé ; ferme ses sessions (409 `password_already_chosen`) | technician.manage | OK | Yes |
| F10 | POST | `/v1/organizations/{id}/technicians/{profileId}/remove` | Retirer un technicien sans mission en cours (409 `technician_has_active_mission`) ; appartenance et sessions fermées | technician.manage | OK | Yes |
| F10 | GET | `/v1/me/technician-profile` | Son dossier, son statut, ce qui manque pour le soumettre | connecté | OK | Yes |
| F10 | PATCH | `/v1/me/technician-profile` | Modifier son dossier (brouillon ou complément demandé) | connecté | OK | Yes |
| F10 | PUT | `/v1/me/technician-profile/photo` | Déposer ou remplacer sa photo de profil (image seulement, sinon 422 `unsupported_file_type`) | connecté | OK | Yes |
| F10 | DELETE | `/v1/me/technician-profile/photo` | Retirer sa photo de profil | connecté | OK | Yes |
| F10 | GET | `/v1/me/technician-profile/photo` | Lien temporaire (5 min) vers sa photo (404 sans photo) | connecté | OK | Yes |
| F10 | POST | `/v1/me/technician-profile/documents` | Déposer un justificatif (multipart, type, expiration) (`Idempotency-Key`) | connecté | OK | Yes |
| F10 | GET | `/v1/me/technician-profile/documents/{id}/download` | Lien temporaire vers un de ses justificatifs | connecté | OK | Yes |
| F10 | POST | `/v1/me/technician-profile/documents/{id}/archive` | Retirer un justificatif déposé par erreur | connecté | OK | Yes |
| F10 | POST | `/v1/me/technician-profile/submit` | Soumettre le dossier à validation | connecté | OK | Yes |
| F10 | GET | `/v1/admin/technician-profiles` | Dossiers à traiter (statut, recherche) | admin:technician.read | OK | Yes |
| F10 | GET | `/v1/admin/technician-profiles/{id}` | Dossier, justificatifs, historique de validation | admin:technician.read | OK | Yes |
| F10 | POST | `/v1/admin/technician-profiles/{id}/start-review` | Passer en vérification (audité) | admin:technician.verify | OK | Yes |
| F10 | POST | `/v1/admin/technician-profiles/{id}/request-changes` | Demander un complément (motif, audité) | admin:technician.verify | OK | Yes |
| F10 | POST | `/v1/admin/technician-profiles/{id}/accept` | Accepter le technicien (dossier complet, audité) | admin:technician.verify | OK | Yes |
| F10 | POST | `/v1/admin/technician-profiles/{id}/refuse` | Refuser (motif obligatoire, audité) | admin:technician.verify | OK | Yes |
| F10 | POST | `/v1/admin/technician-profiles/{id}/suspend` | Suspendre un technicien accepté (motif, audité) | admin:technician.verify | OK | Yes |
| F10 | POST | `/v1/admin/technician-profiles/{id}/reinstate` | Réintégrer un technicien suspendu (motif, audité) | admin:technician.verify | OK | Yes |
| F10 | GET | `/v1/admin/technician-documents/{id}/download` | Lien temporaire vers un justificatif | admin:technician.read | OK | Yes |
| F10 | POST | `/v1/admin/technician-documents/{id}/accept` | Accepter un justificatif (audité) | admin:technician.verify | OK | Yes |
| F10 | POST | `/v1/admin/technician-documents/{id}/reject` | Refuser un justificatif (motif, audité) | admin:technician.verify | OK | Yes |
| F10 | GET | `/v1/admin/technician-document-types` | Types de justificatifs (désactivés sur demande) | admin:technician.read | OK | Yes |
| F10 | POST | `/v1/admin/technician-document-types` | Ajouter un type de justificatif (audité) | admin:technician.verify | OK | Yes |
| F10 | PATCH | `/v1/admin/technician-document-types/{id}` | Modifier un type (exigé, expiration, activation ; audité) | admin:technician.verify | OK | Yes |
| F10 | — | ~~`/v1/internal/technician-documents/expire`~~ | Remplacée par la tâche planifiée du worker (alertes J-21, expiration, blocage ; F12, ADR 0010) : pas de route | — | OK | Yes |
| **F11 Compétences, zones et disponibilités** | | | | | | |
| F11 | GET | `/v1/me/technician-profile/coverage` | Ses compétences, sa zone, sa disponibilité, ce qui manque pour recevoir des demandes | connecté | OK | Yes |
| F11 | PUT | `/v1/me/technician-profile/skills` | Remplacer ses compétences (catégories et types du catalogue) | connecté | OK | Yes |
| F11 | PUT | `/v1/me/technician-profile/service-area` | Définir sa zone : adresse géocodée, rayon, départements entiers (métropole) | connecté | OK | Yes |
| F11 | PUT | `/v1/me/technician-profile/availability` | Disponible ou non, horaires habituels | connecté | OK | Yes |
| F11 | GET | `/v1/me/technician-profile/time-off` | Ses absences (à venir ; `include_past` pour l'historique) | connecté | OK | Yes |
| F11 | POST | `/v1/me/technician-profile/time-off` | Déclarer une absence | connecté | OK | Yes |
| F11 | POST | `/v1/me/technician-profile/time-off/{id}/cancel` | Annuler une absence en cours ou à venir | connecté | OK | Yes |
| F11 | GET | `/v1/admin/technician-profiles/{id}/coverage` | Couverture d'un technicien | admin:technician.read | OK | Yes |
| F11 | — | ~~`/v1/me/calendar-blocks/{id}`~~ | Remplacée par `POST …/time-off/{id}/cancel` : pas de route | — | OK | Yes |
| **F12 Notifications essentielles** | | | | | | |
| F12 | GET | `/v1/me/notifications` | Centre de notifications (plus récentes d'abord, filtre `unread_only`, `unread_count`) | connecté | OK | Yes |
| F12 | GET | `/v1/me/notifications/unread-count` | Nombre de notifications non lues | connecté | OK | Yes |
| F12 | POST | `/v1/me/notifications/{id}/read` | Marquer une notification comme lue | connecté | OK | Yes |
| F12 | POST | `/v1/me/notifications/read-all` | Tout marquer comme lu | connecté | OK | Yes |
| F12 | DELETE | `/v1/me/notifications/{id}` | Supprimer une notification (204 ; effacée en base 2 jours après) | connecté | OK | Yes |
| F12 | DELETE | `/v1/me/notifications` | Supprimer toutes ses notifications, ou les lues (`read_only=true`) ; renvoie `unread_count` | connecté | OK | Yes |
| F12 | GET | `/v1/me/notification-preferences` | Préférences par canal (e-mail, SMS, push) | connecté | TODO | TODO |
| F12 | PUT | `/v1/me/notification-preferences` | Modifier ses préférences | connecté | TODO | TODO |
| F12 | — | ~~`/v1/internal/notifications/deliver`~~ | Remplacée par la file `mail` du worker (BullMQ, ADR 0010) : pas de route | — | OK | Yes |
| **F13 Demandes d'intervention et frais de déplacement** | | | | | | |
| F13 | GET | `/v1/establishments/{id}/travel-fee-estimate?urgency=` | Estimer les frais de déplacement (zone x urgence) avant de créer la demande ; délai : F14 | request.create | OK | Yes |
| F13 | GET | `/v1/admin/travel-fees` | Barème en vigueur | admin:pricing.manage | OK | Yes |
| F13 | PUT | `/v1/admin/travel-fees` | Nouveau barème (nouvelle version, audité) | admin:pricing.manage | OK | Yes |
| F13 | POST | `/v1/establishments/{id}/service-requests` | Créer une demande en brouillon (un équipement de l'établissement, urgence `URGENT` / `NORMAL` / `SCHEDULED` + date et heure, description) (`Idempotency-Key`) | request.create | OK | Yes |
| F13 | PATCH | `/v1/service-requests/{id}` | Modifier un brouillon | request.create | OK | Yes |
| F13 | POST | `/v1/service-requests/{id}/attachments` | Joindre une photo ou un document à un brouillon (10 au plus) (`Idempotency-Key`) | request.create | OK | Yes |
| F13 | GET | `/v1/service-requests/{id}/attachments/{attachmentId}/download` | Lien temporaire vers une pièce jointe (410 `media_expired` après la rétention, ADR 0025 ; vidéo : lien d'une heure, `?variant=poster` pour l'aperçu, 409 `media_processing` / `media_failed`) | request.read | OK | Yes |
| F13 | POST | `/v1/service-requests/{id}/attachments/{attachmentId}/remove` | Retirer une pièce jointe d'un brouillon | request.create | OK | Yes |
| F13 | POST | `/v1/service-requests/{id}/videos` | Préparer une vidéo jointe à un brouillon (45 s, 500 Mo, 3 au plus et dans les 10 pièces jointes) : session de dépôt direct au stockage (ADR 0026) ; 503 `video_unavailable` si non configuré (`Idempotency-Key`) | request.create | OK | Yes |
| F13 | POST | `/v1/service-requests/{id}/videos/{fileId}/complete` | Fin d'envoi : pièce jointe créée (`status: PENDING`), conversion lancée ; 409 `video_not_uploaded` / `video_already_received` (`Idempotency-Key`) | request.create | OK | Yes |
| F13 | GET | `/v1/me/media-capabilities` | Vidéos disponibles ou non, durée et taille maximales, formats acceptés | connecté | OK | Yes |
| F13 | POST | `/v1/service-requests/{id}/submit` | Envoyer la demande : figée (copies de l'équipement et de l'établissement, frais de déplacement) et diffusée aux techniciens (F14) (`Idempotency-Key`) | request.create | OK | Yes |
| F13 | GET | `/v1/organizations/{id}/service-requests` | Lister les demandes des établissements accessibles (filtres : statut, `phase` `ACTIVE` (en cours, du plus récent envoi) ou `CLOSED` (terminées et annulées, de la plus récente clôture, avec `closed_at`), urgence, établissement, équipement, dates) | request.read | OK | Yes |
| F23 | GET | `/v1/organizations/{id}/reviewable-requests` | Demandes terminées que l'utilisateur a créées et peut encore noter, avec la date limite (bouton « Noter » de R01) | request.read | OK | Yes |
| F13 | GET | `/v1/service-requests/{id}` | Détail d'une demande (`allowed_actions`, pièces jointes, copies figées ; `assignment` : affectation en cours ou terminée) | request.read | OK | Yes |
| F13 | GET | `/v1/service-requests/{id}/status-history` | Historique des statuts | request.read | OK | Yes |
| F13 | POST | `/v1/service-requests/{id}/cancel` | Annuler une demande (brouillon, envoyée ou sans technicien ; après affectation : R01, R05) | request.cancel | OK | Yes |
| F13 | POST | `/v1/service-requests/{id}/relaunch` | Relancer une demande sans technicien (frais recalculés, nouvelle recherche) | request.create | OK | Yes |
| F13 | GET | `/v1/service-requests/{id}/tracking` | État court relu par l'écran de suivi : `status`, `fingerprint` (opaque, s'il change la page est relue), `unread_count`, `pace` (SEARCH, ACTIVE, IDLE, FINAL) | request.read | OK | Yes |
| F13 | DELETE | `/v1/service-requests/{id}` | Supprimer un brouillon ou une demande sans technicien (suppression logique) | request.cancel | OK | Yes |
| **F14 Matching, diffusion et choix du technicien** | | | | | | |
| F14 | — | file `dispatch` (worker, chaque minute) | Avancer les vagues de diffusion, expirer les propositions (pas de route : tâche BullMQ, ADR 0011) | worker | OK | Yes |
| F14 | GET | `/v1/me/mission-map?latitude=&longitude=&zone=` | Carte du technicien : propositions en attente et missions en cours à leur position exacte, montant perçu (`technician_fee_cents`), point de départ (`start`), `in_zone` (dans le rayon de la zone autour de `zone_center` : la position donnée, ou le point de départ si `zone=START` ou sans position ; autre valeur : 422), distance depuis la position donnée (les deux ou aucune, sinon 400 `position_incomplete`) ou le point de départ de la zone ; rayon de la zone ; 404 sans dossier technicien | connecté | OK | Yes |
| F14 | GET | `/v1/me/offers?status=` | Ses propositions (en attente par défaut), en ligne ou hors ligne ; acceptée : `assignment_id` (fiche de mission) | connecté | OK | Yes |
| F14 | GET | `/v1/offers/{id}` | Détail d'une proposition (ville seulement ; adresse et contact après acceptation) | offer.read | OK | Yes |
| F14 | POST | `/v1/offers/{id}/accept` | Accepter : le premier qui accepte obtient la demande (affectation atomique, R07) (`Idempotency-Key`) ; le responsable d'une équipe accepte ainsi pour un de ses techniciens (R14) | offer.respond (le technicien) ou technician.manage | OK | Yes |
| F14 | GET | `/v1/organizations/{id}/team-offers` | Demandes en attente proposées à l'équipe, une par demande, avec leurs destinataires (R14) | technician.manage | OK | Yes |
| F14 | GET | `/v1/organizations/{id}/team-assignments` | Missions en cours de l'équipe, avec les collègues vers qui les réaffecter (R14) | technician.manage | OK | Yes |
| F14 | POST | `/v1/assignments/{id}/reassign` | Confier la mission à un collègue qui a reçu la demande, avant le départ et toute position envoyée (409 `assignment_not_reassignable`, `technician_not_offered`, `technician_offline`) | technician.manage | OK | Yes |
| F14 | POST | `/v1/offers/{id}/decline` | Décliner une proposition | offer.respond | OK | Yes |
| F14 | POST | `/v1/service-requests/{id}/price-increase/accept` | Accepter la relance plus chère (urgence sans technicien) : recherche relancée en zone A | request.create | OK | Yes |
| F14 | POST | `/v1/service-requests/{id}/price-increase/decline` | Refuser la relance plus chère | request.create | OK | Yes |
| F14 | GET | `/v1/me/technician-profile/online-status` | Statut en ligne / hors ligne du technicien (source horaires ou bouton, échéance, pause) | connecté | OK | Yes |
| F14 | PUT | `/v1/me/technician-profile/online-status` | Passer en ligne (hors horaires : 30 min) / hors ligne (pendant un créneau : pause jusqu'à sa fin) ; hors ligne : propositions visibles sans notification, acceptation impossible | connecté | OK | Yes |
| F14 | POST | `/v1/me/technician-profile/presence` | Signal d'activité : prolonge de 30 min une fenêtre en ligne encore ouverte | connecté | OK | Yes |
| F14 | GET | `/v1/admin/dispatch-settings` | Paramètres de diffusion en vigueur (zones, durées des vagues, hausse de relance, commission sur le déplacement, estimation du trajet et marge d'arrivée R24) | admin:dispatch.manage | OK | Yes |
| F14 | PUT | `/v1/admin/dispatch-settings` | Nouveaux paramètres (nouvelle version, audité) | admin:dispatch.manage | OK | Yes |
| F06 | GET | `/v1/appearance` | Palette de couleurs en vigueur pour tout le site (`{ palette }` seulement) | public | OK | Yes |
| F06 | GET | `/v1/admin/appearance` | Apparence en vigueur, avec sa version | admin:appearance.manage | OK | Yes |
| F06 | PUT | `/v1/admin/appearance` | Changer la palette du site pour tous les visiteurs (`cuivre`, `encre` ou `inox` ; nouvelle version, auditée) | admin:appearance.manage | OK | Yes |
| F14 | GET | `/v1/me/assignments` | Ses affectations en cours (demande complète, départ, arrivée) | connecté | OK | Yes |
| F14 | GET | `/v1/assignments/{id}` | Détail d'une affectation : adresse, contact, équipement, pièces jointes, arrivée | assignment.read | OK | Yes |
| F14 | GET | `/v1/assignments/{id}/attachments/{attachmentId}/download` | Lien temporaire vers une pièce jointe de la demande affectée (410 `media_expired` après la rétention ; `?variant=poster` pour l'aperçu d'une vidéo) | assignment.read | OK | Yes |
| F14 | GET | `/v1/assignments/{id}/access-photo` | Lien temporaire vers la photo d'accès figée dans la demande (`place.has_access_photo`) | assignment.read | OK | Yes |
| F14 | POST | `/v1/assignments/{id}/start-travel` | Le technicien part vers l'établissement, position facultative ; heure d'arrivée prévue calculée (R24), restaurateur prévenu | assignment.update | OK | Yes |
| F14 | POST | `/v1/assignments/{id}/confirm-on-the-way` | Réponse à « Êtes-vous toujours en route ? » (position facultative) : nouvelle heure prévue, restaurateur prévenu du retard (R24) | assignment.update | OK | Yes |
| F14 | POST | `/v1/assignments/{id}/positions` | Position du technicien : arrivée acquise après 10 min à 200 m au plus (R05), demande « en cours » ; après l'arrivée, présence avant un démarrage planifié (F16) | assignment.update | OK | Yes |
| F14 | POST | `/v1/assignments/{id}/arrival-code` | Arrivée confirmée tout de suite par le code à 4 chiffres du restaurateur (usage unique, 5 erreurs bloquent, audité) | assignment.update | OK | Yes |
| F14 | GET | `/v1/service-requests/{id}/start-code` | Code de démarrage à donner au technicien (restaurateur seul ; `null` quand il ne sert plus) | request.read | OK | Yes |
| F14 | POST | `/v1/service-requests/{id}/start-code/renew` | Nouveau code (erreurs remises à zéro, blocage levé) | request.read | OK | Yes |
| F14 | POST | `/v1/assignments/{id}/withdraw` | Le technicien se désiste avant son arrivée (204) : demande relancée sur toutes les zones, sans frais de déplacement pour lui (R24) | assignment.update | OK | Yes |
| F14 | — | file `dispatch` (worker, chaque minute) | `arrival-watch` : contrôle des retards, question « toujours en route ? », désistement constaté (R24) | worker | OK | Yes |
| F14 | GET | `/v1/me/events` | Flux temps réel (SSE, ADR 0027) : type et identifiant de ce qui a changé ; 204 si le temps réel est éteint ou indisponible | connecté | OK | Yes |
| **F15 Diagnostic et devis** | | | | | | |
| F15 | — | file `quotes` (worker, chaque minute) | Délais des devis : à planifier après 15 min sans choix, expiré après 48 h (pas de route : tâche BullMQ, ADR 0012) | worker | OK | Yes |
| F15 | POST | `/v1/assignments/{id}/diagnosis` | Rapport rapide : cause identifiée ou non (une fois, après l'arrivée) | quote.write | OK | Yes |
| F15 | GET | `/v1/assignments/{id}/diagnosis` | Rapport de diagnostic (technicien) | assignment.read | OK | Yes |
| F15 | POST | `/v1/assignments/{id}/quote` | Envoyer le devis (lignes, créneaux, réparation immédiate possible ou non) : 15 min pour choisir | quote.write | OK | Yes |
| F15 | GET | `/v1/assignments/{id}/quote` | Devis (technicien) | assignment.read | OK | Yes |
| F15 | POST | `/v1/assignments/{id}/quote/revise` | Nouvelle version d'un devis rouvert (nouveaux créneaux) : à planifier, nouveau délai | quote.write | OK | Yes |
| F15 | POST | `/v1/assignments/{id}/quote/slots` | Créneaux d'un devis à planifier envoyé sans créneau (« tout de suite »), ou en réponse à celui du restaurateur : prix inchangé, nouveau délai | quote.write | OK | Yes |
| F15 | POST | `/v1/assignments/{id}/quote/accept-slot` | Accepter le créneau proposé par le restaurateur (heures vérifiées, 409 `quote_slot_changed`) : intervention planifiée, auditée | quote.write | OK | Yes |
| F15 | GET | `/v1/service-requests/{id}/diagnosis` | Rapport de diagnostic (restaurateur) | request.read | OK | Yes |
| F15 | GET | `/v1/service-requests/{id}/quote` | Devis de la demande (restaurateur) | request.read | OK | Yes |
| F15 | GET | `/v1/quotes/{id}` | Détail d'un devis (version en vigueur, historique, actions permises) | request.read | OK | Yes |
| F15 | POST | `/v1/quotes/{id}/accept` | Intervention immédiate : déplacement compris dans le total (audité) (`Idempotency-Key`) | quote.approve | OK | Yes |
| F15 | POST | `/v1/quotes/{id}/schedule` | À planifier : déplacement prélevé seul, 48 h pour choisir un créneau ou refuser | quote.approve | OK | Yes |
| F15 | POST | `/v1/quotes/{id}/choose-slot` | Choisir un créneau proposé (devis accepté pour une intervention planifiée, audité) | quote.approve | OK | Yes |
| F15 | POST | `/v1/quotes/{id}/propose-slot` | Proposer un créneau au technicien (devis à planifier) : un seul à la fois, nouveau délai | quote.approve | OK | Yes |
| F15 | POST | `/v1/quotes/{id}/refuse` | Refuser (motif facultatif ; déplacement prélevé seul, audité) | quote.approve | OK | Yes |
| F15 | POST | `/v1/quotes/{id}/reopen` | Dépréciée (R22, 2026-12-15) : répond toujours 409, la demande est clôturée à l'expiration | quote.approve | OK | Yes |
| F15 | GET | `/v1/admin/quote-settings` | Délais en vigueur (choix, planification) | admin:quote.manage | OK | Yes |
| F15 | PUT | `/v1/admin/quote-settings` | Nouveaux délais (nouvelle version, auditée) | admin:quote.manage | OK | Yes |
| **F16 Intervention et clôture** | | | | | | |
| F16 | GET | `/v1/assignments/{id}/intervention` | Intervention du technicien affecté : compte rendu, pièces, photos | assignment.read | OK | Yes |
| F16 | POST | `/v1/assignments/{id}/intervention` | Démarrer : devis accepté (sans code) ou planifié (code à 4 chiffres du restaurateur ou 10 min de présence sur place ; 5 erreurs bloquent ; méthode auditée) | intervention.update | OK | Yes |
| F16 | PUT | `/v1/assignments/{id}/intervention/report` | Compte rendu : travaux faits, remise en service, remarque, pièces remplacées (jusqu'à la fin) | intervention.update | OK | Yes |
| F16 | POST | `/v1/assignments/{id}/intervention/photos` | Ajouter une photo avant / après (image, 10 Mo, 20 au plus, `Idempotency-Key`) | intervention.update | OK | Yes |
| F16 | POST | `/v1/assignments/{id}/intervention/photos/{photoId}/remove` | Retirer une photo avant la fin | intervention.update | OK | Yes |
| F16 | GET | `/v1/assignments/{id}/intervention/photos/{photoId}/download` | Lien temporaire vers une photo (410 `media_expired` après la rétention) | assignment.read | OK | Yes |
| F16 | POST | `/v1/assignments/{id}/intervention/complete` | Fin : demande clôturée sans validation, entrée vérifiée de l'historique, restaurateur prévenu (`Idempotency-Key`, audité) | intervention.update | OK | Yes |
| F16 | POST | `/v1/assignments/{id}/close` | Clôturer avec le seul rapport : sans devis, ou devis refusé ou expiré (`Idempotency-Key`, audité) | intervention.update | OK | Yes |
| F16 | GET | `/v1/service-requests/{id}/intervention` | Intervention de la demande (restaurateur) | intervention.read | OK | Yes |
| F16 | GET | `/v1/service-requests/{id}/intervention/photos/{photoId}/download` | Lien temporaire vers une photo (restaurateur ; 410 `media_expired` après la rétention) | intervention.read | OK | Yes |
| F16 | POST | `/v1/quotes/{id}/renew-start-code` | Nouveau code de démarrage d'une intervention planifiée (compatibilité ; voir `…/start-code/renew`) | quote.approve | OK | Yes |
| F16 | GET | `/v1/me/interventions` | Historique : ses missions terminées (résumé de la demande sans contact ni consignes, type de lieu, issue, date de clôture), paginé | connecté | OK | Yes |
| F16 | GET | `/v1/me/interventions/{id}` | Une de ses missions terminées (id de l'affectation) | connecté | OK | Yes |
| F16 | GET | `/v1/service-requests/{id}/final-price` | Prix final de la demande clôturée : déplacement + devis réalisé (409 `request_not_completed` avant) | request.read | OK | Yes |
| **F17 Paiement initial** | | | | | | |
| F17 | POST | `/v1/service-requests/{id}/payments` | Créer un paiement (déplacement ou devis, `Idempotency-Key`) | payment.create | TODO | TODO |
| F17 | GET | `/v1/payments` | Lister les paiements (filtres) | payment.read | TODO | TODO |
| F17 | GET | `/v1/payments/{id}` | Détail et statut d'un paiement | payment.read | TODO | TODO |
| F17 | GET | `/v1/organizations/{id}/finances` | Résumé des dépenses du mois (`?month=AAAA-MM`, heure de Paris), agrégats seulement : totaux, répartition par nature (camembert), nombre d'opérations, 5 premiers établissements et équipements plus « Autres » ; plus de liste d'opérations (2026-12-18) | request.read | fait | `test/interventions.e2e-spec.ts` |
| F17 | GET | `/v1/me/finances` | Résumé des recettes du mois du technicien : payé par le client et perçu (déplacement moins la commission, `net_travel_cents`) ; regroupements `null` | authentifié | fait | `test/interventions.e2e-spec.ts` |
| F17 | GET | `/v1/organizations/{id}/finances/operations` | Opérations du mois, paginées (`month`, `limit` 1-100 défaut 20, `offset`) : `{items, total}` | request.read | fait | `test/interventions.e2e-spec.ts` |
| F17 | GET | `/v1/me/finances/operations` | Opérations du technicien, mêmes règles | authentifié | fait | `test/interventions.e2e-spec.ts` |
| F17 | GET | `/v1/organizations/{id}/finances/export` | Export CSV du mois (`text/csv`, `depenses-AAAA-MM.csv` ; « ; », virgule décimale, BOM) | request.read | fait | `test/interventions.e2e-spec.ts` |
| F17 | GET | `/v1/me/finances/export` | Export CSV du technicien (`recettes-AAAA-MM.csv`, colonne « Perçu ») | authentifié | fait | `test/interventions.e2e-spec.ts` |
| F17 | GET | `/v1/organizations/{id}/finances/history` | Dépenses par mois, du plus récent au plus ancien (`before`, `limit` 1-24, 6 par défaut ; curseur `next_before`, jamais avant le premier mois d'activité) | request.read | fait | `test/interventions.e2e-spec.ts` |
| F17 | GET | `/v1/me/finances/history` | Recettes du technicien par mois, mêmes règles | authentifié | fait | `test/interventions.e2e-spec.ts` |
| F17 | GET | `/v1/service-requests/{id}/financial-history` | Historique financier de la commande | payment.read | TODO | TODO |
| F17 | POST | `/v1/webhooks/payments` | Événements du prestataire de paiement (signature vérifiée, idempotent) | webhook | TODO | TODO |
| F17 | POST | `/v1/admin/payments/{id}/refunds` | Rembourser (total ou partiel, motif, audité) | admin:payment.refund | TODO | TODO |
| **F18 Interventions planifiées** | | | | | | |
| F18 | POST | `/v1/service-requests/{id}/schedule` | Demander une intervention ultérieure (date ou plage horaire) | request.create | TODO | TODO |
| F18 | GET | `/v1/organizations/{id}/schedule` | Rendez-vous à venir des établissements accessibles : demandes planifiées (date souhaitée) et réparations au créneau choisi, du plus proche au plus lointain | request.read | OK | Yes |
| F18 | GET | `/v1/organizations/{id}/ongoing-interventions` | Interventions en cours des établissements accessibles (du technicien trouvé à la réparation), avec l'étape, l'arrivée prévue et la décision attendue ; sans les rendez-vous à venir (accueil R00) | request.read | OK | Yes |
| F18 | GET | `/v1/me/schedule` | Rendez-vous à venir du technicien : interventions planifiées acceptées et réparations au créneau choisi | connecté | OK | Yes |
| F18 | GET | `/v1/me/appointments` | (remplacée par les deux routes `schedule` ci-dessus, 2026-12-10) | connecté | TODO | TODO |
| F18 | GET | `/v1/appointments/{id}` | Détail d'un rendez-vous | appointment.read | TODO | TODO |
| F18 | POST | `/v1/appointments/{id}/confirm` | Confirmer le créneau (contrôle des conflits de calendrier) | appointment.update | TODO | TODO |
| F18 | POST | `/v1/appointments/{id}/reschedule` | Proposer un autre créneau | appointment.update | TODO | TODO |
| F18 | POST | `/v1/appointments/{id}/cancel` | Annuler un rendez-vous | appointment.update | TODO | TODO |
| F18 | POST | `/v1/internal/scheduled-requests/publish` | Publier les demandes planifiées à l'heure prévue | interne | TODO | TODO |
| F18 | POST | `/v1/internal/reminders/send` | Rappels avant rendez-vous | interne | TODO | TODO |
| **F19 Partage des bibliothèques** | | | | | | |
| F19 | GET | `/v1/libraries/{id}/members` | Membres et rôles d'une bibliothèque partagée | library.read | TODO | TODO |
| F19 | POST | `/v1/libraries/{id}/invitations` | Inviter un utilisateur ou une organisation (rôle) | library.share | TODO | TODO |
| F19 | POST | `/v1/library-invitations/{token}/accept` | Accepter un partage | connecté | TODO | TODO |
| F19 | POST | `/v1/library-invitations/{token}/decline` | Refuser un partage | connecté | TODO | TODO |
| F19 | PATCH | `/v1/libraries/{id}/members/{memberId}` | Changer le rôle d'un membre (audité) | library.share | TODO | TODO |
| F19 | POST | `/v1/libraries/{id}/members/{memberId}/revoke` | Révoquer un accès (audité) | library.share | TODO | TODO |
| **F20 Gestion avancée des équipements** | | | | | | |
| F20 | GET | `/v1/equipment-units/{id}/qr-code` | QR code / identifiant interne d'une unité | equipment.read | TODO | TODO |
| F20 | GET | `/v1/equipment-units/by-code/{code}` | Retrouver une unité par son QR code | equipment.read | TODO | TODO |
| F20 | GET | `/v1/libraries/{id}/export` | Exporter une bibliothèque (CSV) | library.export | TODO | TODO |
| F20 | GET | `/v1/me/warranty-alerts` | Garanties expirant bientôt | connecté | TODO | TODO |
| F20 | POST | `/v1/internal/warranties/check` | Calcul des alertes d'expiration | interne | TODO | TODO |
| **F21 Planning technicien** | | | | | | |
| F21 | — | ~~`/v1/me/calendar`~~, ~~`/v1/me/working-hours`~~ | Remplacées par `GET /v1/me/schedule` (F18) et les routes de F11 (`coverage`, `availability`, `time-off`) : pas de route | — | OK | Yes |
| **F22 Messagerie** | | | | | | |
| F22 | GET | `/v1/service-requests/{id}/messages` | Conversation de la demande (restaurateur) : ouverte ou en lecture seule, `allowed_actions`, 300 derniers messages ; `?after={messageId}` : seulement ce qui est arrivé depuis | request.read | OK | Yes |
| F22 | POST | `/v1/service-requests/{id}/messages` | Écrire au technicien affecté, aussi après la clôture : texte (2 000 caractères), photo, ou les deux ; suite possible d'un numéro retenue 30 s (`held_until`) ; coordonnées refusées (`422 message_contact_details`) ; jamais modifié (`Idempotency-Key`) | message.send | OK | Yes |
| F22 | GET | `/v1/service-requests/{id}/messages/{messageId}/photo` | Lien temporaire vers la photo ou la vidéo d'un message (410 `media_expired` après la rétention ; `?variant=poster` : aperçu d'une vidéo) | request.read | OK | Yes |
| F22 | POST | `/v1/service-requests/{id}/messages/videos` | Préparer une vidéo (45 s, 500 Mo, 10 par conversation) : session de dépôt direct (ADR 0026) (`Idempotency-Key`) | message.send | OK | Yes |
| F22 | POST | `/v1/service-requests/{id}/messages/videos/{fileId}/complete` | Fin d'envoi : message créé (texte facultatif), vidéo convertie en quelques minutes (`Idempotency-Key`) | message.send | OK | Yes |
| F22 | GET | `/v1/assignments/{id}/messages` | Conversation de l'affectation (technicien), toujours ouverte après la clôture ; `?after=` comme ci-dessus | assignment.read | OK | Yes |
| F22 | POST | `/v1/assignments/{id}/messages` | Écrire au restaurateur, aussi après la clôture ; suite possible d'un numéro retenue 30 s (`held_until`) ; coordonnées refusées (`Idempotency-Key`) | message.send | OK | Yes |
| F22 | GET | `/v1/assignments/{id}/messages/{messageId}/photo` | Lien temporaire vers la photo ou la vidéo d'un message (410 `media_expired` après la rétention ; `?variant=poster`) | assignment.read | OK | Yes |
| F22 | POST | `/v1/assignments/{id}/messages/videos` | Préparer une vidéo (technicien) (`Idempotency-Key`) | message.send | OK | Yes |
| F22 | POST | `/v1/assignments/{id}/messages/videos/{fileId}/complete` | Fin d'envoi d'une vidéo (technicien) (`Idempotency-Key`) | message.send | OK | Yes |
| F22 | GET | `/v1/service-requests/{id}/messages/unread-count` | Nombre de messages non lus, sans lire la conversation | request.read | OK | Yes |
| F22 | GET | `/v1/assignments/{id}/messages/unread-count` | Même nombre, côté technicien | assignment.read | OK | Yes |
| F22 | POST | `/v1/service-requests/{id}/messages/read` | Conversation lue (messagerie ouverte à l'écran) : remet `unread_count` à zéro | request.read | OK | Yes |
| F22 | POST | `/v1/assignments/{id}/messages/read` | Conversation lue par le technicien (messagerie ouverte à l'écran) | assignment.read | OK | Yes |
| F23 | GET | `/v1/service-requests/{id}/review` | Avis sur l'intervention (null s'il n'est pas donné), échéance `deadline` et `allowed_actions` (`review`) | request.read | OK | Yes |
| F23 | POST | `/v1/service-requests/{id}/review` | Noter l'intervention clôturée (créateur seul, dans les 7 jours) : ponctualité et compétence (1 à 5), commentaire facultatif ; une seule fois (409) ; notifie le technicien | request.review | OK | Yes |
| F22 | GET | `/v1/admin/service-requests/{id}/messages` | Accès administratif encadré (litige, motif, audité) | admin:dispute.manage | OK | TODO |
| **F23 Avis et qualité de service** | | | | | | |
| F23 | GET | `/v1/assignments/{id}/review` | Avis de la mission vu par le technicien (sans le prénom du client), signalement et `allowed_actions` (`report`) | assignment.read | OK | Yes |
| F23 | POST | `/v1/assignments/{id}/review/report` | Signaler un avis injurieux (motif facultatif ; une fois, 409) | assignment.read | OK | Yes |
| F23 | GET | `/v1/me/reviews` | Avis reçus en détail, paginés, avec moyennes | connecté | OK | Yes |
| F23 | GET | `/v1/admin/review-reports` | Signalements d'avis (`status` OPEN ou RESOLVED) | admin:review.moderate | OK | Yes |
| F23 | POST | `/v1/admin/review-reports/{id}/resolve` | Conserver l'avis (`KEPT`) ou masquer le commentaire (`COMMENT_HIDDEN`) ; audité, une fois (409) | admin:review.moderate | OK | Yes |
| F23 | GET | `/v1/service-requests/{id}/technician` | Fiche du technicien de la demande (2026-12-18) : nom, photo (`has_photo`), ville et code postal de départ, distance à l'établissement (km), moyennes et 20 derniers avis de tous ses clients sans leur auteur (commentaire masqué = `null`), favori, `allowed_actions` (`add_favorite` / `remove_favorite`) ; 404 sans technicien | request.read | OK | Yes |
| F23 | GET | `/v1/technician-profiles/{id}/photo` | Lien temporaire (5 min) vers la photo d'un technicien qui a servi une organisation de l'utilisateur (sinon 404) | connecté | OK | Yes |
| F14 | GET | `/v1/organizations/{id}/favorite-technicians` | Techniciens favoris de l'organisation (résumé : photo, note, ville de départ) | request.read | OK | Yes |
| F14 | PUT | `/v1/organizations/{id}/favorite-technicians/{technicianProfileId}` | Ajouter un favori (seulement un technicien qui a servi l'organisation, sinon 404 `technician_not_found` ; idempotent, 204) | technician.favorite | OK | Yes |
| F14 | DELETE | `/v1/organizations/{id}/favorite-technicians/{technicianProfileId}` | Retirer un favori (retrait logique, idempotent, 204) | technician.favorite | OK | Yes |
| F23 | GET | `/v1/technician-profiles/{id}` | Profil public d'un technicien (compétences, fiabilité) | connecté | TODO | TODO |
| F23 | POST | `/v1/reviews/{id}/reply` | Réponse du technicien à un avis | review.reply | TODO | TODO |
| **F24 Administration opérationnelle et litiges** | | | | | | |
| F24 | GET | `/v1/admin/service-requests` | Tableau de bord des demandes (recherche multicritère) | admin:request.read | TODO | TODO |
| F24 | GET | `/v1/admin/service-requests/{id}` | Dossier complet d'une demande (devis, rapports, paiements) | admin:request.read | TODO | TODO |
| F24 | POST | `/v1/admin/service-requests/{id}/change-status` | Modifier un statut avec motif obligatoire (audité) | admin:request.update_status | TODO | TODO |
| F24 | POST | `/v1/admin/service-requests/{id}/reassign` | Réaffecter une demande | admin:request.update_status | TODO | TODO |
| F24 | GET | `/v1/admin/interventions-map` | Carte des interventions en cours | admin:request.read | TODO | TODO |
| F24 | POST | `/v1/disputes` | Ouvrir un litige sur une demande ou une intervention | dispute.create | TODO | TODO |
| F24 | GET | `/v1/disputes/{id}` | Détail d'un litige | dispute.read | TODO | TODO |
| F24 | POST | `/v1/disputes/{id}/messages` | Échanger dans le litige (justificatifs) | dispute.read | TODO | TODO |
| F24 | GET | `/v1/admin/disputes` | Litiges à traiter | admin:dispute.manage | TODO | TODO |
| F24 | POST | `/v1/admin/disputes/{id}/assign` | Assigner un gestionnaire | admin:dispute.manage | TODO | TODO |
| F24 | POST | `/v1/admin/disputes/{id}/decide` | Décision et motif (remboursement éventuel, audité) | admin:dispute.manage | TODO | TODO |
| F24 | GET | `/v1/admin/pricing-rules` | Règles de tarification du déplacement | admin:pricing.manage | TODO | TODO |
| F24 | PUT | `/v1/admin/pricing-rules` | Modifier les règles (versionnées, auditées) | admin:pricing.manage | TODO | TODO |
| F24 | GET | `/v1/admin/notification-templates` | Modèles de notifications | admin:notification.manage | TODO | TODO |
| F24 | PUT | `/v1/admin/notification-templates/{code}` | Modifier un modèle | admin:notification.manage | TODO | TODO |
| F24 | POST | `/v1/admin/exports` | Lancer un export de données autorisé | admin:export.create | TODO | TODO |
| F24 | GET | `/v1/admin/exports/{id}` | Statut et téléchargement d'un export | admin:export.create | TODO | TODO |
| **F25 Gestion financière avancée** | | | | | | |
| F25 | GET | `/v1/admin/commission-rules` | Règles de commission | admin:finance.manage | TODO | TODO |
| F25 | PUT | `/v1/admin/commission-rules` | Modifier les règles (versionnées, auditées) | admin:finance.manage | TODO | TODO |
| F25 | GET | `/v1/admin/payouts` | Reversements aux techniciens | admin:finance.read | TODO | TODO |
| F25 | POST | `/v1/admin/payouts/{id}/release` | Déclencher un reversement (audité) | admin:finance.manage | TODO | TODO |
| F25 | GET | `/v1/admin/reconciliation` | État de rapprochement | admin:finance.read | TODO | TODO |
| F25 | GET | `/v1/admin/accounting-exports` | Exports comptables | admin:finance.read | TODO | TODO |
| F25 | GET | `/v1/me/invoices` | Ses factures (restaurateur ou technicien) | connecté | TODO | TODO |
| F25 | GET | `/v1/invoices/{id}` | Détail et téléchargement d'une facture | invoice.read | TODO | TODO |
| **F26 Matching avancé** | | | | | | |
| F26 | GET | `/v1/admin/matching-settings` | Paramètres du score de matching | admin:matching.manage | TODO | TODO |
| F26 | PUT | `/v1/admin/matching-settings` | Modifier les paramètres (audité) | admin:matching.manage | TODO | TODO |
| F26 | GET | `/v1/admin/service-requests/{id}/matching-explanation` | Critères ayant conduit aux propositions | admin:request.read | TODO | TODO |
| **F27 Maintenance préventive** | | | | | | |
| F27 | GET | `/v1/equipment/{id}/maintenance-plans` | Plans d'entretien d'un équipement | equipment.read | TODO | TODO |
| F27 | POST | `/v1/equipment/{id}/maintenance-plans` | Créer un plan d'entretien (périodicité) | equipment.update | TODO | TODO |
| F27 | PATCH | `/v1/maintenance-plans/{id}` | Modifier ou suspendre un plan | equipment.update | TODO | TODO |
| F27 | GET | `/v1/me/maintenance-reminders` | Rappels d'entretien à venir | connecté | TODO | TODO |
| F27 | POST | `/v1/maintenance-reminders/{id}/create-request` | Créer une demande depuis un rappel | request.create | TODO | TODO |
| F27 | POST | `/v1/internal/maintenance-reminders/generate` | Générer les rappels périodiques | interne | TODO | TODO |
| **F28 Automatisation documentaire** | | | | | | |
| F28 | POST | `/v1/document-extractions` | Lancer la lecture assistée d'une facture déposée | equipment.update | TODO | TODO |
| F28 | GET | `/v1/document-extractions/{id}` | Résultat proposé (marque, modèle, date, n° de série, doublons) | equipment.read | TODO | TODO |
| F28 | POST | `/v1/document-extractions/{id}/confirm` | Valider (et corriger) avant enregistrement sur la fiche | equipment.update | TODO | TODO |
| **F29 Analytics et pilotage** | | | | | | |
| F29 | GET | `/v1/admin/analytics/overview` | Indicateurs clés (demandes, taux de prise en charge, délais, devis, annulations, CA, commissions, satisfaction) | admin:analytics.read | TODO | TODO |
| F29 | GET | `/v1/admin/analytics/breakdown` | Indicateurs par zone, catégorie et période | admin:analytics.read | TODO | TODO |
| **F30 Applications mobiles** | | | | | | |
| F30 | POST | `/v1/me/push-devices` | Enregistrer un appareil pour les notifications push | connecté | TODO | TODO |
| F30 | DELETE | `/v1/me/push-devices/{id}` | Retirer un appareil | connecté | TODO | TODO |
| **F31 Pièces détachées** | | | | | | |
| F31 | GET | `/v1/spare-parts` | Chercher une pièce (`q` : nom, marque, description, référence sans espaces ni tirets ; `equipment_type_id`, `department` ; `sort` : `NEAREST` par défaut ou `RECENT` ; `from_establishment_id` : distances depuis cet établissement, 404 s'il n'est pas accessible ; pagination) : pièces disponibles des CHR acceptés, sans téléphone ni adresse ; `distance_from` dit d'où les distances sont mesurées (`ESTABLISHMENT`, `SERVICE_AREA`, `DEPOT`, ou `null`) | connecté | OK | Yes |
| F31 | GET | `/v1/spare-parts/{id}` | Détail d'une pièce, sans les coordonnées (404 `spare_part_not_found` si retirée ou CHR non visible) | connecté | OK | Yes |
| F31 | GET | `/v1/spare-parts/{id}/contact` | Coordonnées : CHR, personne à appeler, téléphone, lieu de retrait et sa position (`latitude`, `longitude`, null si non localisé) pour la carte et « Y aller » | connecté | OK | Yes |
| F31 | GET | `/v1/spare-parts/{id}/photo` | Lien temporaire (5 minutes) vers la photo d'une pièce publiée, ou d'une pièce de son organisation même avant l'acceptation du dossier (404 `spare_part_photo_not_found`) | connecté | OK | Yes |
| F31 | GET | `/v1/organizations/{id}/spare-parts` | Pièces disponibles du service technique, paginées (`limit`, `offset`, `total`) et filtrées par `q` (nom, marque, référence, référence interne), avec `external_ref`, `visible` par pièce (quantité non nulle), avec `visible` (dossier accepté) et `allowed_actions` (409 `spare_parts_chr_only` hors CHR) | spare_part.manage | OK | Yes |
| F31 | POST | `/v1/organizations/{id}/spare-parts` | Proposer une pièce (422 `unsupported_territory`, `equipment_type_not_found` ; adresse géolocalisée si possible) (`Idempotency-Key`) | spare_part.manage | OK | Yes |
| F31 | PATCH | `/v1/organizations/{id}/spare-parts/{partId}` | Modifier une pièce disponible (adresse relocalisée si elle change) | spare_part.manage | OK | Yes |
| F31 | POST | `/v1/organizations/{id}/spare-parts/{partId}/withdraw` | Retirer une pièce : elle disparaît pour tous (204) | spare_part.manage | OK | Yes |
| F31 | PUT | `/v1/organizations/{id}/spare-parts/{partId}/photo` | Déposer ou remplacer la photo (une image, sinon 422 `unsupported_file_type`) | spare_part.manage | OK | Yes |
| F31 | DELETE | `/v1/organizations/{id}/spare-parts/{partId}/photo` | Retirer la photo | spare_part.manage | OK | Yes |
| F31 | GET | `/v1/organizations/{id}/spare-parts/integration` | Réglages de l'import (lieu de retrait, contact, état par défaut ; `null` si absents), jeton de synchronisation sans sa valeur (4 derniers caractères, création, dernier envoi), `max_items_per_call` | spare_part.manage | OK | Yes |
| F31 | PUT | `/v1/organizations/{id}/spare-parts/integration` | Enregistrer le lieu de retrait, le contact et l'état donnés aux pièces créées par un import (adresse géolocalisée si possible ; 422 `unsupported_territory`) | spare_part.manage | OK | Yes |
| F31 | POST | `/v1/organizations/{id}/spare-parts/integration/token` | Créer le jeton de synchronisation (remplace le précédent), montré une seule fois (201 ; 409 `import_settings_required`) | spare_part.manage | OK | Yes |
| F31 | DELETE | `/v1/organizations/{id}/spare-parts/integration/token` | Révoquer le jeton (204) | spare_part.manage | OK | Yes |
| F31 | POST | `/v1/organizations/{id}/spare-parts/import` | Importer un fichier CSV (`file`, 2 Mo, 2 000 lignes ; `?dry_run=true` pour l'aperçu) : création, ou quantité et prix d'une pièce déjà présente ; rapport (`created`, `updated`, `unchanged`, `ignored`, `rejected`, `errors`, `changes`) ; 409 `import_settings_required`, 422 `unsupported_file_type`, `missing_columns`, `empty_file`, `too_many_rows` | spare_part.manage | OK | Yes |
| F31 | POST | `/v1/spare-parts/sync` | Synchronisation appelée par le logiciel de stock du CHR (`Authorization: Bearer kitchn_sp_…`) : `items` (200 au plus, 100 Ko), `dry_run` ; même règle et même rapport que l'import ; 401 `invalid_sync_token`, 403 `organization_suspended`, 413 `payload_too_large`, 429 au-delà de 30 appels par minute. Relayée par le front à `POST /api/pieces/synchronisation` | jeton de synchronisation | OK | Yes |
| **F32 Scan de la plaque signalétique** | | | | | | |
| F32 | POST | `/v1/organizations/{id}/equipment-plate-readings` | Lire une photo de plaque : marque, modèle, n° de série, puissance et autres informations proposés, rien d'enregistré | equipment.manage | OK | OK |

Les applications mobiles réutilisent toutes les routes ci-dessus ; seules les routes propres au push leur sont ajoutées.

## Points à trancher avant de coder certaines routes
- Fournisseur d'e-mail (vérification, réinitialisation, invitations) : nécessaire pour les routes e-mail de F02 et F04 (ADR à écrire).
- Stockage de fichiers (F09, F10, F13, F16) et tâches asynchrones (routes `interne`) : ADR à écrire (`decisions/0003-stack-marketplace.md`).
- Règles métier R01 à R17 (`../fonctionnalites/regles-a-valider.md`) pour F13 à F18, F24 et F25.
