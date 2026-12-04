# F14 : Matching, diffusion et choix du technicien

- **Statut** : faite en partie (API : diffusion, propositions, affectation, relance plus chère, bouton en ligne ; écrans à faire). Restent : arrivée sur place, départ, désistement (questions ouvertes de R05), annulation après affectation, pièces jointes visibles du technicien.
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-04)
- **Dépend de** : F11 (compétences, zones, disponibilités), F13 (demande envoyée, frais figés), F12 (notifications)
- **Utilisée par / prévue pour** : F15 (devis du technicien affecté), F16 (intervention), F17 (paiement du déplacement), F22 (messagerie), F26 (matching avancé)

## Objectif
Une demande envoyée est proposée automatiquement aux techniciens compatibles, par **vagues** de plus en plus éloignées. Le **premier technicien qui accepte** obtient la demande. Si une demande urgente ne trouve personne, le restaurateur peut la relancer plus chère.

## Décisions du propriétaire (2026-12-04)
- **R07** : le restaurateur n'a **pas de droit de regard** sur le technicien qui accepte : le premier qui accepte obtient la mission.
- **Bouton en ligne / hors ligne** du technicien : hors ligne, il **reçoit quand même les propositions** (visibles dans sa liste) mais **sans notification**, sauf pour les **demandes urgentes qui n'ont pas trouvé de technicien**.
- **Relance plus chère (R02)** : demande urgente, aucune réponse après **deux vagues** (zones A et B) : au lancement de la vague C, on propose **en même temps** au restaurateur de relancer plus cher (**+15 à 20 %** ; 15 % par défaut, modifiable par l'administration). S'il accepte, la recherche **repart de la zone A** au nouveau prix.
- **Délais (R04)** : la diffusion avance par vagues dont la durée dépend de l'urgence (paramètres modifiables) ; la prise en compte du nombre de techniciens en ligne viendra avec F26.

## Règles métier
- **Lancement** : à l'envoi de la demande (F13), puis chaque minute par le worker. Le traitement est idempotent (une demande verrouillée à la fois).
- **Candidats** : `app.find_technician_candidates` (F11) : dossier accepté, disponible, compétent pour le type (ou la catégorie) de l'équipement, adresse dans son rayon ou son département couvert, pas d'absence ni hors horaires au moment visé (maintenant ; créneau pour une demande planifiée).
- **Zones** selon la distance technicien → établissement : **A** ≤ 10 km, **B** ≤ 25 km, **C** au-delà (et distance inconnue). Paramètres `zone_a_km`, `zone_b_km`.
- **Vagues** : A, puis B, puis C. Elles sont **cumulatives** : les propositions d'une vague restent ouvertes pendant les suivantes ; un technicien n'a qu'une proposition en attente par demande. Une vague **sans technicien se termine aussitôt** (passage immédiat à la suivante).
- **Durée d'une vague** : urgente 10 min, normale 40 min ; planifiée 6 h, réduite pour finir 24 h avant le créneau, jamais plus courte qu'une vague urgente.
- **Notifications des techniciens** (`offer.received`, lien `/technicien/propositions/{id}` ; e-mail pour une urgence) : technicien **en ligne** toujours ; **hors ligne** seulement pour une demande urgente en vague C ou relancée plus chère.
- **Relance plus chère** (demandes urgentes seulement) : proposée une seule fois, au lancement de la vague C (`price_increase.status = PROPOSED`, notification `service_request.price_increase_proposed` avec e-mail). Le restaurateur (`request.create`) :
  - **accepte** : les frais de déplacement deviennent `arrondi_à_l'euro(frais x (100 + %) / 100)` (sans les bornes du barème), le détail est ajouté à `pricing_snapshot.price_increase` ; la vague en cours est close (`SUPERSEDED`), les propositions en attente sont retirées (`WITHDRAWN`) et la recherche repart en zone A au nouveau prix. Possible aussi après `NO_TECHNICIAN` (la demande repasse à `SUBMITTED`) ;
  - **refuse** : la recherche continue jusqu'à la fin de la vague C.
  - Sinon : `no_price_increase_proposed` (409).
- **Fin sans technicien** : après la vague C (ou C relancée), la demande passe à **`NO_TECHNICIAN`**, les propositions en attente expirent, le créateur est prévenu (`service_request.no_technician`, e-mail). Elle reste annulable sans frais ; une urgence peut encore être relancée plus cher si ce n'est pas déjà fait.
- **Acceptation** (`offer.respond`, dossier accepté sinon `technician_not_verified` 403) : affectation **atomique** (verrou de la demande, index unique « une affectation active par demande ») ; la demande passe à **`ASSIGNED`** (historique : auteur = technicien), les autres propositions passent à `TAKEN`, la vague est close (`ACCEPTED`), le créateur est prévenu (`service_request.assigned`, e-mail, prénom et initiale du technicien). Proposition plus en attente ou demande plus disponible : `offer_not_available` (409).
- **Refus** : la proposition passe à `DECLINED` ; la diffusion continue.
- **Ce que voit le technicien** : avant acceptation, urgence, date planifiée, description, équipement (type, marque, modèle, puissance, problèmes connus, caractéristiques), **ville et code postal**, distance, frais de déplacement ; **après acceptation** seulement, nom de l'établissement, adresse, contact et consignes d'accès, fiche complète de l'équipement. Pas de pièces jointes pour l'instant.
- **Ce que voit le restaurateur** (détail de la demande) : `price_increase`, `assignment` (technicien affecté), `dispatch` (vague en cours : numéro, zone, fin) ; jamais la liste des propositions.
- **Annulation** : possible en `DRAFT`, `SUBMITTED` et `NO_TECHNICIAN` ; la vague est close (`CANCELLED`), les propositions retirées. Après affectation : à définir (R01, R05).
- **Paramètres** (`GET` / `PUT /v1/admin/dispatch-settings`, `admin:dispatch.manage`) : zones (1 ≤ A < B ≤ 200 km, sinon `invalid_dispatch_zones`), durées des vagues (1 à 1 440 min ; planifiée 1 à 10 080), arrêt avant créneau (0 à 168 h), hausse de relance (1 à 100 %). Chaque modification crée une version, auditée (`dispatch_settings.updated`).
- **Isolation** (ADR 0011) : la diffusion tourne dans le contexte système `dispatch` ; l'organisation cliente ne voit jamais les propositions ; un technicien ne voit que les siennes (404 `offer_not_found` sinon).

## Données concernées
Migration `f14_dispatch` : `dispatch_settings`, `dispatch_rounds`, `technician_offers`, `assignments` ; colonnes `price_increase_*` de `service_requests`, statuts `ASSIGNED` et `NO_TECHNICIAN` ; `is_online`, `online_changed_at` de `technician_profiles`. Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/me/offers?status=` | connecté (ses propositions) | faite |
| GET | `/v1/offers/{id}` | `offer.read` | faite |
| POST | `/v1/offers/{id}/accept` | `offer.respond` | faite |
| POST | `/v1/offers/{id}/decline` | `offer.respond` | faite |
| POST | `/v1/service-requests/{id}/price-increase/accept` | `request.create` | faite |
| POST | `/v1/service-requests/{id}/price-increase/decline` | `request.create` | faite |
| GET / PUT | `/v1/me/technician-profile/online-status` | connecté (technicien) | faite |
| GET / PUT | `/v1/admin/dispatch-settings` | `admin:dispatch.manage` | faite |
| POST | `/v1/assignments/{id}/arrive` (géolocalisation, R05) | `assignment.update` | prévue |
| POST | `/v1/assignments/{id}/start-travel`, `/withdraw` | `assignment.update` | prévue |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Propositions du technicien, bouton en ligne / hors ligne | `/technicien/propositions` | à faire |
| Détail d'une proposition (accepter, décliner) | `/technicien/propositions/{id}` | à faire |
| Suivi de la recherche et relance plus chère (restaurateur) | `/demandes/{id}` | à faire |
| Paramètres de diffusion (administration) | `/admin/diffusion` | à faire |

## Critères d'acceptation
- [x] Vagues A, B, C cumulatives ; vague vide terminée aussitôt (e2e `dispatch.e2e-spec.ts`).
- [x] Technicien hors ligne : proposition reçue sans notification, sauf urgence en vague C ou relancée.
- [x] Relance proposée au lancement de la vague C d'une urgence ; acceptée : nouveaux frais, recherche repartie en zone A, anciennes propositions retirées.
- [x] Premier qui accepte : demande `ASSIGNED`, second refusé (409), autres propositions `TAKEN`.
- [x] Demande normale sans preneur : `NO_TECHNICIAN`, propositions expirées, annulation possible.
- [x] Passage périodique (`sweep`) : reprend les vagues terminées.
- [x] Isolation : le client et les autres techniciens ne voient pas les propositions (API et RLS).
- [ ] Écrans.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **F15 / F16** : le technicien affecté lit la demande par sa proposition acceptée ; F15 ajoutera une lecture directe (politique RLS sur `assignments`) et les pièces jointes.
- **R05** : arrivée validée par géolocalisation (`assignments` recevra `arrived_at`, position, distance) ; questions ouvertes : distance maximale, délai si le devis reste en attente, moyen de paiement.
- **F17** : frais de déplacement à facturer = `service_requests.travel_fee_cents` (relance comprise).
- **F26** : durées de vague selon l'heure et le nombre de techniciens en ligne (`is_online`), classement des candidats.
- **Annulation après affectation, désistement du technicien** : règles à trancher (R01, R02).
