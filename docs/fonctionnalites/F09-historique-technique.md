# F09 : Historique technique des équipements

- **Statut** : faite (API ; écran du restaurateur fait le 2026-12-07). Les entrées vérifiées viendront des interventions (F16).
- **Issue(s)** : aucune (demande directe du propriétaire)
- **Dépend de** : F08 (équipements, documents)
- **Utilisée par / prévue pour** : F13 (contexte d'une demande d'intervention), F16 (entrées vérifiées), F20 (alertes, export), F28 (lecture automatique des factures)

## Objectif
Le restaurateur reconstitue l'historique technique d'un équipement : pannes, réparations, entretiens et pièces changées, même quand il ne connaît que l'année. La plateforme distinguera clairement ce qui est **déclaré** par le restaurateur de ce qui est **vérifié** par une intervention.

## Règles métier
- **Séparation des historiques** (spécification 1.7) : l'historique **technique** (`equipment_history_entries`, ici) est distinct de l'historique des **modifications** de la fiche (`equipment_events`, F08) et du journal d'audit (F05). L'ajout et le retrait d'une entrée technique sont notés dans l'historique des modifications (`HISTORY_ENTRY_ADDED`, `HISTORY_ENTRY_WITHDRAWN`).
- **Provenance** (`source`) : `DECLARED` (déclarée par le restaurateur, seule possible par l'API aujourd'hui) ou `VERIFIED` (constatée par une intervention de la plateforme, F16).
- **Types** (`kind`) : `BREAKDOWN` (panne), `REPAIR` (réparation), `MAINTENANCE` (entretien), `PART_REPLACEMENT` (remplacement de pièce), `OTHER`.
- **Date** : `occurred_on` facultative (« date inconnue »), avec `occurred_on_precision` `DAY` (défaut), `MONTH` (ramenée au 1er du mois) ou `YEAR` (au 1er janvier) ; jamais dans le futur (`occurred_on_in_future`) ; une précision sans date est refusée (`occurred_on_precision_without_date`).
- **Contenu** : `description` obligatoire (2000 caractères au plus), `replaced_parts` facultatif ; un **document** déjà joint au même équipement (facture de réparation…) peut être rattaché (`document_id`, sinon `unknown_document`, 422).
- **Jamais réécrite** : une entrée ne se modifie pas. Une déclaration erronée est **retirée** avec un motif (`POST …/history/{entryId}/withdraw`), puis redéclarée correctement ; elle reste visible avec `include_withdrawn=true`. Une entrée vérifiée ne se retire jamais (`verified_entry_locked`, 409). Second retrait : `history_entry_already_withdrawn` (409). Garanti aussi en base (déclencheur `equipment_history_entries_guard`).
- **Ordre** : du plus récent au plus ancien ; dates inconnues à la fin. Filtres : `source`, `kind`, `include_withdrawn`.
- **Droits** : lecture avec `equipment.read` ; déclaration et retrait avec `equipment.manage` (propriétaires, ou membres autorisés, F08). `allowed_actions` indique `withdraw` quand c'est possible. Équipement archivé : ni déclaration ni retrait (`equipment_archived`, 409).
- **Isolation** : hors périmètre = 404, par l'API et par la RLS (test de fuite e2e).

## Données concernées
Table `equipment_history_entries` (migration `f09_equipment_history`) ; nouveaux types d'événement `HISTORY_ENTRY_ADDED`, `HISTORY_ENTRY_WITHDRAWN` dans `equipment_events`. Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/equipment/{id}/history` | equipment.read | faite |
| POST | `/v1/equipment/{id}/history` | equipment.manage | faite |
| POST | `/v1/equipment/{id}/history/{entryId}/withdraw` | equipment.manage | faite |

Idempotence : en-tête facultatif `Idempotency-Key` sur la déclaration d'une entrée d'historique ; même clé et même requête = réponse enregistrée rejouée, sans nouvel effet (`../architecture/api.md`).

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Historique technique dans la fiche équipement (frise, déclaration, retrait) | `/equipements/{id}`, onglet historique (R12, `../web/pages-restaurateur.md`) | faite |

## Critères d'acceptation
- [x] Déclaration d'une panne, réparation, entretien ou pièce changée, avec date exacte, approximative ou inconnue.
- [x] Document du même équipement rattachable ; date future et précision sans date refusées.
- [x] Ordre chronologique, dates inconnues à la fin ; filtres par provenance et type.
- [x] Retrait motivé d'une déclaration, sans effacement ; entrée vérifiée non retirable ; réécriture impossible en base.
- [x] Lecture pour les membres, déclaration réservée à `equipment.manage` ; isolation des organisations.
- [x] Entrées vérifiées créées par les interventions (F16, 2026-12-08 : colonne `intervention_id`, renvoyée par `GET …/history`).
- [ ] Écrans.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F16 : à la clôture d'une intervention, créer une entrée `VERIFIED` ; ajouter alors une colonne `intervention_id` (nullable, clé étrangère vers les interventions) à `equipment_history_entries`, et l'afficher dans `GET …/history`.
- F13 : la demande d'intervention pourra montrer au technicien l'historique technique de l'équipement (entrées non retirées).
- F28 : une facture lue automatiquement pourra proposer une entrée `REPAIR` pré-remplie (toujours `DECLARED`).
