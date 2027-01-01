# F08 : Bibliothèques, équipements, photos et documents

- **Statut** : faite (API ; écrans du restaurateur faits le 2026-12-07, marques de l'administration le 2026-12-08)
- **Issue(s)** : aucune (demande directe du propriétaire, champs validés avec lui le 2026-12-02)
- **Dépend de** : F04 (établissements, membres), F07 (catalogue), ADR 0008 (stockage des fichiers)
- **Utilisée par / prévue pour** : F09 (historique déclaré), F13 (demande d'intervention sur un équipement), F16 (interventions vérifiées), F19 (partage des bibliothèques), F20 (garanties, alertes, QR code)

## Objectif
Un restaurateur déclare ses équipements, rangés par site physique (établissement) et par bibliothèque : type, marque, date d'achat, garantie, problèmes déjà rencontrés, photos et documents. Il peut corriger une erreur de site ou suivre un déménagement en déplaçant l'équipement ; tout est historisé.

## Règles métier
- **Une fiche = une machine physique** (R12, tranchée le 2026-12-02) : chaque appareil a sa fiche, pour un suivi d'intervention sans ambiguïté. Pour plusieurs appareils identiques, `POST /v1/libraries/{id}/equipment/batch` crée de 2 à 20 fiches en une fois (champs communs + ce qui diffère : n° de série, date d'achat, garantie…), tout ou rien ; l'interface proposera une quantité.
- **Rattachement** : un équipement est dans une **bibliothèque**, elle-même dans un **établissement** (site physique) de l'organisation. Nom de bibliothèque unique par établissement, sans tenir compte de la casse (`library_name_taken`, 409) ; pas de bibliothèque dans un établissement archivé (`establishment_archived`, 409). En base, des clés étrangères composites garantissent qu'une bibliothèque, un équipement, son historique et ses documents restent dans la même organisation.
- **Champs de la fiche** (liste validée avec le propriétaire) :

| Champ | Règle |
|---|---|
| Type de produit | `equipment_type_id` (catalogue, suggestions) **ou** `custom_type_name` (« Autre », saisi) : exactement un (`equipment_type_required`, `equipment_type_conflict`, 422). Un type du catalogue doit être actif (`unknown_equipment_type`) ; un équipement garde son type s'il est désactivé ensuite. Choisir l'un efface l'autre. |
| Chaud / Froid | `thermal_class` : déduite du type du catalogue (`thermal_class_mismatch` si contradiction) ; obligatoire pour un type saisi (`thermal_class_required`). Contrôlée aussi en base (déclencheur). |
| Nom | `name`, facultatif, pour distinguer deux appareils ; `display_name` = nom, sinon type. |
| Marque | `brand_id` (liste, suggestions selon le type) **ou** `custom_brand_name` (« Autre ») ; marque inconnue ou désactivée : `unknown_brand` (422). `model` facultatif. |
| N° de série ou identifiant | `serial_number`, facultatif ; la photo de la plaque est un document `SERIAL_PLATE`. |
| Date d'achat | `purchase_date` (AAAA-MM-JJ) avec `purchase_date_precision` `DAY` (défaut), `MONTH` (ramenée au 1er du mois) ou `YEAR` (au 1er janvier) ; jamais dans le futur (`purchase_date_in_future`) ; date réelle (`invalid_date`). |
| Acheté neuf / d'occasion | `purchase_condition` : `NEW`, `USED`, ou vide. |
| Sous garantie | `warranty_status` : `YES`, `NO`, `UNKNOWN` (défaut) ; `warranty_end_date` seulement si `YES` (`warranty_end_date_without_warranty`), effacée sinon. `warranty_document_missing` = garantie déclarée sans document `WARRANTY` actif (le document peut être ajouté plus tard). |
| Puissance | `power_kw`, facultative, > 0, 2 décimales au plus. |
| Problèmes déjà rencontrés | `known_issues` : `YES`, `NO`, `UNKNOWN` (défaut) ; si `YES` : `issue_frequency` (`ONCE`, `SEVERAL`, `FREQUENT`) et `replaced_parts` (texte), sinon refusés (`issue_details_without_issue`) ou effacés. |
| Autres | `description`, `location_in_establishment` (emplacement dans le site). |
| Caractéristiques du type | `attributes` : validées par le catalogue (`invalid_attributes`, 422, détail par champ `attributes.<code>`) ; vides pour un type saisi (`attributes_without_type`). |
| Informations de la plaque | `plate_details` : 30 couples libellé (60 caractères) et valeur (100) au plus ; la liste envoyée remplace l'ancienne (F32) |

- **Modification** (`PATCH`) : seuls les champs fournis changent (`null` efface) ; `version` obligatoire, refus si la fiche a changé entre-temps (`version_conflict`, 409). Un changement sans effet n'écrit rien.
- **Déplacement** (`POST /v1/equipment/{id}/move`) : vers une autre bibliothèque **de la même organisation**, même dans un autre établissement (erreur de saisie, déménagement). La destination doit être accessible à l'utilisateur, sinon elle est introuvable (404) ; même bibliothèque : `same_library` (409) ; `version` obligatoire. Tracé dans l'historique (de / vers) et dans le journal d'audit (`equipment.moved`). Le transfert vers une autre organisation n'existe pas (R11).
- **Archivage** (suppression logique) et **restauration** : historique et documents conservés ; un équipement archivé ne se modifie, ne se déplace et ne reçoit de document qu'après restauration (`equipment_archived`, 409). Audité (`equipment.archived`, `equipment.restored`).
- **Historique des modifications** (`equipment_events`, ajout seul) : `CREATED` (emplacement), `UPDATED` (champs modifiés), `MOVED` (de / vers), `ARCHIVED`, `RESTORED`, `DOCUMENT_ADDED`, `DOCUMENT_ARCHIVED`, `HISTORY_ENTRY_ADDED`, `HISTORY_ENTRY_WITHDRAWN` (F09), avec l'auteur. L'historique technique (pannes, réparations) est à part : F09.
- **Photos et documents** (ADR 0008) : envoi multipart (`file` + `kind` + `title` facultatif), 10 Mo au plus (`payload_too_large`, 413), **type réel** vérifié sur les premiers octets : JPEG, PNG, WebP, HEIC, PDF (`unsupported_file_type`, 422). Types : `PHOTO`, `SERIAL_PLATE`, `WARRANTY`, `INVOICE`, `MANUAL`, `OTHER`. Fichier stocké sous un nom aléatoire dans le bucket privé, nom d'origine nettoyé, empreinte SHA-256. Lecture par un **lien temporaire de 5 minutes**. Archivage d'un document : le fichier est conservé.
- **Recherche** (`GET /v1/organizations/{id}/equipment`) : établissement, bibliothèque, Chaud / Froid, catégorie du catalogue (sous-catégories comprises), type, marque, garantie, texte (nom, type, marque, modèle, n° de série) ; archivés exclus sauf `include_archived=true` ; toujours limitée aux établissements accessibles à l'utilisateur.
- **Droits** (R11, tranchée en partie le 2026-12-02) :
  - lecture (`equipment.read`) : propriétaire, gérant, employé, sur leurs établissements ;
  - gestion (`equipment.manage` : ajouter, modifier, déplacer, archiver, documents) : **seulement les propriétaires par défaut**, qui peuvent la **déléguer** à un membre (`PUT /v1/organizations/{id}/members/{userId}/permissions`) ; on ne délègue que ce que son propre rôle donne (`cannot_delegate_permission`, 403), et seulement des permissions délégables (`permission_not_delegable`, 422). Délégation auditée (`organization_member.permissions_updated`), retirée avec le membre ;
  - bibliothèques (`library.manage`) : propriétaires ;
  - `allowed_actions` dans chaque fiche indique au front ce que l'utilisateur peut faire.
- **Isolation** : hors périmètre (autre organisation, établissement non attribué) = 404, par l'API et par la RLS (tests de fuite e2e).

## Données concernées
Tables `libraries`, `equipment`, `equipment_events`, `files`, `equipment_documents`, `organization_member_permissions`, `equipment_brands`, `equipment_brand_types` (migration `f08_equipment`) ; catalogue de départ (8 sous-catégories, 38 types) et 73 marques courantes en France avec leurs types de produits. Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/establishments/{id}/libraries` | equipment.read | faite |
| POST | `/v1/establishments/{id}/libraries` | library.manage | faite |
| GET | `/v1/organizations/{id}/libraries` | equipment.read | faite |
| GET | `/v1/libraries/{id}` | equipment.read | faite |
| PATCH | `/v1/libraries/{id}` | library.manage | faite |
| POST | `/v1/libraries/{id}/equipment` | equipment.manage | faite |
| POST | `/v1/libraries/{id}/equipment/batch` | equipment.manage | faite |
| GET | `/v1/organizations/{id}/equipment` | equipment.read | faite |
| GET | `/v1/equipment/{id}` | equipment.read | faite |
| PATCH | `/v1/equipment/{id}` | equipment.manage | faite |
| POST | `/v1/equipment/{id}/move` | equipment.manage | faite |
| POST | `/v1/equipment/{id}/archive` | equipment.manage | faite |
| POST | `/v1/equipment/{id}/restore` | equipment.manage | faite |
| GET | `/v1/equipment/{id}/events` | equipment.read | faite |
| GET | `/v1/equipment/{id}/documents` | equipment.read | faite |
| POST | `/v1/equipment/{id}/documents` | equipment.manage | faite |
| GET | `/v1/equipment-documents/{id}/download` | equipment.read | faite |
| POST | `/v1/equipment-documents/{id}/archive` | equipment.manage | faite |
| GET | `/v1/organizations/{id}/members/{userId}/permissions` | organization.read | faite |
| PUT | `/v1/organizations/{id}/members/{userId}/permissions` | organization.manage_members | faite |
| GET | `/v1/catalog/brands` | connecté | faite |
| GET / POST | `/v1/admin/catalog/brands` | admin:catalog.manage | faite |
| PATCH | `/v1/admin/catalog/brands/{id}` | admin:catalog.manage | faite |
| PUT | `/v1/admin/catalog/brands/{id}/equipment-types` | admin:catalog.manage | faite |

Idempotence : en-tête facultatif `Idempotency-Key` sur la création d'une bibliothèque, d'un équipement, d'un lot d'équipements et ajout d'une photo ou d'un document ; même clé et même requête = réponse enregistrée rejouée, sans nouvel effet (`../architecture/api.md`).

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Bibliothèques d'un site, liste et recherche d'équipements | `/equipements`, `/etablissements/{id}` (R10, R21, `../web/pages-restaurateur.md`) | `/equipements` faite (quatre états, hors ligne, archivage avec « Annuler ») ; R21 faite |
| Ajout d'un équipement (suggestions de type et de marque, « Autre », quantité) | `/equipements/nouveau` (R11) | faite (quatre états, ajout hors ligne en file) |
| Fiche d'un équipement (modification, photos et documents, historique, déplacement, archivage) | `/equipements/{id}` (R12) | faite |
| Droits des membres (délégation de la gestion des équipements) | `/organisation` (R30) | faite |
| Marques et types associés (back-office) | `/admin/catalogue/marques` (A32, `../web/pages-admin.md`) | faite (2026-12-08) |

## Critères d'acceptation
- [x] Bibliothèques par établissement, noms uniques ; création réservée aux propriétaires.
- [x] Équipement du catalogue ou saisi ; Chaud / Froid déduit ou exigé ; marque de la liste ou saisie ; date approximative ; garantie et problèmes cohérents ; caractéristiques du type validées.
- [x] Création en lot (une fiche par machine), tout ou rien.
- [x] Modification avec contrôle de version ; historique des champs modifiés.
- [x] Déplacement entre sites de la même organisation, tracé et audité ; destination hors périmètre introuvable.
- [x] Archivage et restauration ; archivé non modifiable et hors des listes par défaut.
- [x] Photos et documents : type réel, 10 Mo, lien temporaire, archivage ; garantie sans document signalée.
- [x] Gestion réservée aux propriétaires, délégable à un membre ; employé en lecture seule sur ses sites.
- [x] Aucune donnée visible ni modifiable depuis une autre organisation (API et RLS).
- [ ] Écrans.
- [x] Réécriture des photos au dépôt, sans position GPS (ADR 0028, lot 1).
- [ ] Antivirus des PDF et des photos HEIC (ADR 0028) : codé, à mettre en service (`apps/file-scanner/README.md`).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F09 (faite) : historique technique dans une table dédiée, `equipment_history_entries` (`F09-historique-technique.md`).
- F13 : une demande d'intervention vise un `equipment_id` (copie figée de la fiche dans la demande) ; la classe thermique sert au matching (F14).
- F19 : partage d'une bibliothèque avec d'autres membres ou organisations (`library_members`).
- F20 : alertes de fin de garantie (`warranty_end_date`), QR code par équipement, export.
- Transfert d'un équipement vers une autre organisation (revente) et règle d'archivage définitive : R11, encore ouverts.
