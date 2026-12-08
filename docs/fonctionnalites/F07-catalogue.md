# F07 : Catalogue Chaud / Froid et caractéristiques dynamiques

- **Statut** : faite (API ; écrans du back-office faits le 2026-12-08)
- **Issue(s)** : aucune (demande directe du propriétaire)
- **Dépend de** : F06
- **Utilisée par / prévue pour** : F08 (équipements créés depuis un type, valeurs des caractéristiques), F11 (compétences Chaud / Froid des techniciens)

## Objectif
L'administration tient un catalogue de référence : catégories Chaud et Froid, sous-catégories, types d'équipements et caractéristiques attendues pour chaque type (puissance, capacité, fluide…). Les restaurateurs s'en serviront pour déclarer leurs équipements (F08). Ajouter un type ou une caractéristique se fait par l'API, jamais par une migration.

## Règles métier
- **Racines fixes** : « Chaud » (`HOT`) et « Froid » (`COLD`), créées par la migration ; elles ne se renomment ni ne se désactivent (`root_category_locked`, 409).
- **Sous-catégories** : créées sous une catégorie active (`category_inactive`, 409), à n'importe quelle profondeur ; elles **héritent de la classe thermique** de leur parent et **ne changent jamais de parent** (contrôlé par l'API et par un déclencheur en base). Nom unique sous un même parent, sans tenir compte de la casse (`category_name_taken`, 409). `position` règle l'ordre d'affichage.
- **Types d'équipements** : rattachés à une catégorie active ; nom unique dans la catégorie, sans tenir compte de la casse (`equipment_type_name_taken`, 409) ; description facultative. Un type peut changer de catégorie, mais **pas de classe thermique** (`thermal_class_mismatch`, 409).
- **Désactivation, jamais de suppression** (`is_active`) : une catégorie désactivée disparaît du catalogue public avec ses sous-catégories et leurs types ; un type désactivé aussi. Le **détail d'un type reste lisible** même désactivé : les équipements déjà déclarés (F08) y font référence.
- **Caractéristiques dynamiques** : `code` stable (`^[a-z][a-z0-9_]{1,49}$`, unique, `attribute_code_taken`, 409), libellé, type de valeur `TEXT`, `NUMBER`, `BOOLEAN` ou `ENUM`. Unité réservée à `NUMBER` ; valeurs permises obligatoires pour `ENUM` et interdites sinon (`invalid_attribute_definition`, 422). Le code et le type de valeur **ne changent jamais** (les valeurs des équipements y sont rattachées) ; libellé, unité et valeurs permises se modifient. Retirer une valeur permise ne touche pas aux équipements qui l'utilisent.
- **Caractéristiques d'un type** : `PUT …/attributes` remplace l'ensemble, dans l'ordre d'affichage, avec le caractère obligatoire de chacune. Une caractéristique retirée garde sa ligne (`removed_at`). Caractéristique inconnue ou en double : `unknown_attribute_definition` (422). Les caractéristiques sont rattachées au **type** (et non à la catégorie), comme prévu par le modèle de données.
- **Validation des valeurs** (pour F08) : `validateAttributeValues(specs, values)` (`apps/api/src/modules/catalog/attribute-values.ts`) refuse les codes inconnus, les obligatoires manquants, les mauvais types et les valeurs `ENUM` non permises ; rogne les textes (500 caractères au plus) et retire les valeurs facultatives vides. `CatalogService.attributeSpecs(typeId)` fournit les caractéristiques attendues.
- **Accès** : lecture du catalogue pour tout utilisateur connecté (catégories et types actifs) ; gestion avec `admin:catalog.manage` (et le second facteur, F06). Toute modification est auditée (`equipment_category.*`, `equipment_type.*`, `attribute_definition.*`).
- **Isolation** : données de référence communes à toute la plateforme, sans organisation : pas de RLS ni de test de fuite entre organisations.

## Données concernées
Tables `equipment_categories`, `equipment_types`, `equipment_attribute_definitions`, `equipment_type_attributes` (migration `f07_catalog`), permission `admin:catalog.manage`. Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/catalog/categories` | connecté | faite |
| GET | `/v1/catalog/equipment-types` | connecté | faite |
| GET | `/v1/catalog/equipment-types/{id}` | connecté | faite |
| GET | `/v1/admin/catalog/categories` | admin:catalog.manage | faite |
| POST | `/v1/admin/catalog/categories` | admin:catalog.manage | faite |
| PATCH | `/v1/admin/catalog/categories/{id}` | admin:catalog.manage | faite |
| GET | `/v1/admin/catalog/equipment-types` | admin:catalog.manage | faite |
| POST | `/v1/admin/catalog/equipment-types` | admin:catalog.manage | faite |
| PATCH | `/v1/admin/catalog/equipment-types/{id}` | admin:catalog.manage | faite |
| PUT | `/v1/admin/catalog/equipment-types/{id}/attributes` | admin:catalog.manage | faite |
| GET | `/v1/admin/catalog/attribute-definitions` | admin:catalog.manage | faite |
| POST | `/v1/admin/catalog/attribute-definitions` | admin:catalog.manage | faite |
| PATCH | `/v1/admin/catalog/attribute-definitions/{id}` | admin:catalog.manage | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Catégories et types (back-office) | `/admin/catalogue` (A30, `../web/pages-admin.md`) | faite (2026-12-08) |
| Type : fiche et caractéristiques ordonnées | `/admin/catalogue/types/{id}` (A31) | faite (2026-12-08) |
| Définitions des caractéristiques | `/admin/catalogue/caracteristiques` (A33) | faite (2026-12-08) |
| Choix d'un type à la création d'un équipement | `/equipements/nouveau` (R11, `../web/pages-restaurateur.md`) | faite |

## Critères d'acceptation
- [x] Racines Chaud et Froid présentes et verrouillées ; sous-catégories héritant de la classe thermique, sans changement de parent (API et base).
- [x] Unicité des noms sans tenir compte de la casse ; codes de caractéristiques uniques et figés.
- [x] Forme des caractéristiques cohérente avec le type de valeur (unité, valeurs permises).
- [x] Caractéristiques d'un type ordonnées, obligatoires ou non, retirées logiquement.
- [x] Catalogue public : seulement les éléments actifs ; filtres par catégorie (sous-catégories comprises), classe thermique et nom.
- [x] Désactivation sans suppression ; détail d'un type désactivé lisible ; gestion réservée et auditée.
- [ ] Écrans du back-office.
- [x] Catalogue de départ inséré avec F08 (8 sous-catégories, 38 types courants en CHR), modifiable par l'administration.
- [ ] Caractéristiques des types (puissance, cuves, fluide…) à saisir par l'administration.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F08 : `equipment.equipment_type_id` (nullable pour un équipement personnalisé) → `equipment_types` ; `thermal_class` recopiée du type, ou choisie pour un équipement personnalisé ; `attributes jsonb` validé par `validateAttributeValues` avec `CatalogService.attributeSpecs` (importer `CatalogModule`). Les filtres « Chaud / Froid, catégorie » de `GET /v1/equipment` s'appuieront sur la classe thermique et l'arborescence des catégories.
- F11 : compétences des techniciens sur `thermal_class` (et plus tard sur les catégories).
- Marques (F08) : liste de référence et types de produits par marque, dans le même module, gérées avec `admin:catalog.manage`.
