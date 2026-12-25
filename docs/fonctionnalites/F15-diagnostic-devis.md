# F15 : Diagnostic et devis

- **Statut** : faite en partie (API : rapport de diagnostic, devis versionné, choix du restaurateur, délais, clôture de la demande à l’expiration (R22) ; écrans du technicien et du restaurateur faits le 2026-12-07, écran de l'administration à faire). Restent : paiement (F17, ADR du prestataire), commission (R15), cas « pièce non disponible ».
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-04)
- **Dépend de** : F14 (affectation, arrivée confirmée sur place), F13 (frais de déplacement figés), F12 (notifications)
- **Utilisée par / prévue pour** : F16 (intervention et clôture), F17 (facturation du déplacement et de la réparation), F18 (créneau choisi), F24 (litiges)

## Objectif
Une fois son arrivée confirmée, le technicien envoie un **rapport rapide** (cause identifiée ou non), puis, s'il le souhaite, un **devis** de réparation avec des **créneaux** qu'il propose. Le restaurateur choisit dans les 15 minutes : réparation immédiate, réparation à planifier, ou refus.

## Décisions du propriétaire (2026-12-04, R05, R08)
- Le devis est **facultatif** : le rapport de diagnostic suffit pour que le déplacement soit dû (R01).
- Le technicien propose les **créneaux** (R08) ; le restaurateur en choisit un.
- **Choix dans les 15 minutes** (délai modifiable) : **immédiat** (déplacement compris dans le total), **planifier** (déplacement prélevé tout de suite, deux factures ; 48 h pour choisir un créneau ou refuser), **refus** (déplacement prélevé).
- **Refus = demande clôturée (2026-12-10)** : dans la même transaction, la demande passe à `COMPLETED` (« Clôturée », historique : auteur = restaurateur), l'affectation est terminée (`COMPLETED`) : le technicien n'est plus affecté et perd l'accès à la demande. Le constat du rapport de diagnostic entre dans l'historique de l'équipement (`VERIFIED`, `BREAKDOWN`), audit `service_request.closed`. La notification `quote.refused` au technicien l'indique.
- **Créneau proposé par le restaurateur (2026-12-25)** : devis à planifier, il peut proposer un créneau, que le technicien en ait proposé ou non. Un seul à la fois ; une nouvelle proposition remplace la précédente. Le technicien l'accepte (intervention planifiée) ou répond par ses créneaux. Choix d'implémentation à confirmer : chaque proposition relance le délai de 48 h, comme celles du technicien.
- **Pièce manquante (R05, 2026-12-10, à développer)** : le devis indique un délai de livraison (3 j, 5 j…) et des créneaux d'installation ; la demande redevient visible des autres techniciens pendant **2 h** ; un technicien qui a la pièce peut reprendre le devis sans le renégocier, en proposant seulement un autre prix de pièce (accepté ou refusé par le restaurateur) ; sans reprise, l'auteur du devis le garde.
- **Sans réponse** dans le délai : le devis passe « à planifier ». **Sans créneau ni refus en 48 h** : il expire sans autre prélèvement et **la demande est clôturée pour de bon** (R22, 2026-12-15) : plus de réouverture ; les deux parties sont prévenues.

## Règles métier
- **Rapport de diagnostic** (`quote.write`) : un seul par affectation, figé ; seulement après l'arrivée confirmée (`arrival_not_confirmed` 409), par le technicien affecté (`not_assigned_technician` 403), sur une demande `IN_PROGRESS` (`request_not_in_progress` 409) ; second envoi : `diagnosis_already_submitted` (409). Le créateur de la demande est prévenu (`service_request.diagnosis_submitted`).
- **Devis** (`quote.write`) : un seul par affectation (`quote_already_exists` 409), après le rapport (`diagnosis_required` 409). Contenu :
  - 1 à 30 **lignes** : nature (`PART` pièce, `LABOR` main-d'œuvre, `OTHER`), libellé, quantité (deux décimales), prix unitaire HT en centimes, **taux de TVA par ligne** en points de base (0 pour un technicien non assujetti) ;
  - 1 à 5 **créneaux** : futurs, 12 h au plus, dans les 90 jours, sans doublon (`invalid_quote_slots` 422). **Aucun créneau** possible si la réparation est possible tout de suite (décision du propriétaire, 2026-12-10) : le formulaire masque les créneaux quand « Tout de suite » est coché ; si le restaurateur choisit de planifier (ou ne répond pas à temps), le technicien propose ensuite ses créneaux (`propose_slots`) ;
  - `immediate_available` : réparation possible tout de suite ; sinon le restaurateur ne peut que planifier ou refuser ;
  - note facultative.
- **Totaux** calculés par l'API : total HT de chaque ligne arrondi au centime, TVA calculée ligne par ligne, TTC = HT + TVA. Les frais de déplacement de la demande (relance comprise) sont recopiés dans la version (`travel_fee_cents`) et la réponse donne le total avec déplacement pour le choix immédiat. La commission de la plateforme n'est pas incluse (R15 ouverte).
- **Versions** : une version n'est jamais modifiée. Le devis pointe sur sa version en vigueur (`current_version`).
- **Cycle de vie** (statut `quote_status`, historique `quote_status_history`) :

| De | Action | Vers | Déplacement (`travel_fee_included`) |
|---|---|---|---|
| `SUBMITTED` | `accept` (si `immediate_available`, sinon `immediate_not_available` 409) | `ACCEPTED` | compris dans le total |
| `SUBMITTED` | `schedule` | `TO_SCHEDULE` (délai : maintenant + 48 h) | prélevé seul |
| `SUBMITTED` | `refuse` | `REFUSED` | prélevé seul |
| `SUBMITTED` | délai de choix écoulé | `TO_SCHEDULE` (délai : fin du délai de choix + 48 h) | prélevé seul |
| `TO_SCHEDULE` | `choose_slot` (créneau de la version en vigueur, `invalid_quote_slot` 422 ; futur, `quote_slot_past` 409) ; seulement si la version a des créneaux | `SCHEDULED` | inchangé |
| `TO_SCHEDULE` sans créneau, ou créneau du restaurateur en attente | `propose_slots` (technicien : 1 à 5 créneaux ajoutés à la version en vigueur, prix inchangé, une fois par demande du restaurateur) | `TO_SCHEDULE` (nouveau délai de 48 h) | inchangé |
| `TO_SCHEDULE` | `propose_slot` (restaurateur : un créneau futur, 12 h au plus, dans les 90 jours) | `TO_SCHEDULE` (nouveau délai de 48 h) | inchangé |
| `TO_SCHEDULE`, créneau du restaurateur en attente | `accept_slot` (technicien ; `quote_slot_changed` ou `quote_slot_past` 409) | `SCHEDULED` | inchangé |
| `TO_SCHEDULE` | `refuse` | `REFUSED` | inchangé |
| `TO_SCHEDULE` | délai de planification écoulé | `EXPIRED` | inchangé |
| `EXPIRED` | `reopen` (restaurateur) | `REOPENED` | inchangé |
| `REOPENED` | `revise` (technicien : nouvelle version, lignes et créneaux) | `TO_SCHEDULE` (nouveau délai de 48 h) | inchangé |

- Toute autre action : `quote_action_not_allowed` (409). Les décisions du restaurateur demandent `quote.approve` ; organisation suspendue : `organization_suspended` (409).
- **Délais** : appliqués avant chaque décision et à chaque lecture (l'état rendu est toujours à jour), et chaque minute par le worker (file `quotes`, contexte système `quotes`, ADR 0012) pour prévenir les deux parties à temps. Un passage de délai est enregistré dans l'historique sans auteur, même si l'action demandée est ensuite refusée.
- **Notifications** : au restaurateur (créateur de la demande) `quote.submitted` (e-mail), `quote.to_schedule`, `quote.expired`, `quote.revised` (aussi pour des créneaux proposés après coup, e-mail), `quote.slot_accepted` (e-mail) ; au technicien `quote.accepted`, `quote.to_schedule`, `quote.slot_chosen`, `quote.slot_requested` (créneau du restaurateur, e-mail), `quote.refused`, `quote.expired`, `quote.reopened` (e-mail). `quote.to_schedule` part aussi par e-mail au technicien quand le devis n'a pas de créneau : lui seul peut débloquer la suite (2026-12-25).
- **Facturation** : rien n'est prélevé par F15. `travel_fee_included` et `decided_at` disent à F17 quoi facturer et quand (une facture si `true`, deux sinon). Le déplacement reste dû même sans devis (R01).
- **Audit** : `quote.accepted`, `quote.slot_chosen`, `quote.refused`, `quote_settings.updated`.
- **Paramètres** (`GET` / `PUT /v1/admin/quote-settings`, `admin:quote.manage`) : délai de choix (1 à 240 min, défaut 15), délai de planification (1 à 720 h, défaut 48). Chaque modification crée une version, auditée ; elle s'applique aux devis envoyés ensuite (le délai de choix est posé à l'envoi) et aux passages « à planifier » suivants.
- **Isolation** : lecture par l'organisation cliente (et l'établissement de la demande) et par l'organisation du technicien ; une autre organisation reçoit 404 (`quote_not_found`, `diagnosis_not_found`, `assignment_not_found`).

## Données concernées
Migration `f15_quotes` : `quote_settings`, `diagnostic_reports`, `quotes`, `quote_versions`, `quote_lines`, `quote_slots`, `quote_status_history` ; types `quote_status`, `quote_line_kind`. Chaque table reprend l'organisation cliente et celle du technicien par clé étrangère composite depuis l'affectation : elles ne peuvent pas diverger. Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET / POST | `/v1/assignments/{id}/diagnosis` | `assignment.read` / `quote.write` | faite |
| GET / POST | `/v1/assignments/{id}/quote` | `assignment.read` / `quote.write` | faite |
| POST | `/v1/assignments/{id}/quote/revise` | `quote.write` | faite |
| POST | `/v1/assignments/{id}/quote/slots` | `quote.write` | faite (2026-12-10) |
| POST | `/v1/assignments/{id}/quote/accept-slot` | `quote.write` | faite (2026-12-25) |
| GET | `/v1/service-requests/{id}/diagnosis` | `request.read` | faite |
| GET | `/v1/service-requests/{id}/quote` | `request.read` | faite |
| GET | `/v1/quotes/{id}` | `request.read` | faite |
| POST | `/v1/quotes/{id}/accept`, `/schedule`, `/choose-slot`, `/propose-slot`, `/refuse`, `/reopen` | `quote.approve` | faite |
| GET / PUT | `/v1/admin/quote-settings` | `admin:quote.manage` | faite |

Idempotence : en-tête facultatif `Idempotency-Key` sur la acceptation d'un devis (intervention immédiate) ; même clé et même requête = réponse enregistrée rejouée, sans nouvel effet (`../architecture/api.md`).

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Rapport et devis (technicien) | `/technicien/affectations/{id}` (T13, `../web/pages-technicien.md`) | faits (chargement en squelette, vide, erreur, confirmation) ; brouillon du devis gardé sur l'appareil |
| Devis et choix (restaurateur), compte à rebours | `/demandes/{id}` (R03, `../web/pages-restaurateur.md`) | faite |
| Paramètres des devis (administration) | `/admin/devis` (A42) | faite (2026-12-08) |

## Critères d'acceptation
- [x] Rapport refusé avant l'arrivée confirmée, accepté après, unique (e2e `on-site.e2e-spec.ts`).
- [x] Devis refusé sans rapport ; totaux HT, TVA, TTC calculés par l'API ; créneaux invalides refusés.
- [x] Immédiat : `ACCEPTED`, déplacement compris ; refusé si `immediate_available` est faux.
- [x] « Tout de suite » sans créneau : à planifier, puis créneaux proposés par le technicien (prix et version inchangés, une seule fois), choix d'un créneau ; sans créneau et sans « tout de suite » : refusé (`on-site.e2e-spec.ts`).
- [x] Planifier puis refuser ; sans réponse : à planifier puis expiré (worker), demande clôturée, réouverture refusée (409).
- [x] Isolation : une autre organisation ne voit ni le rapport ni le devis (API et RLS).
- [x] Paramètres versionnés et audités.
- [x] Écran du technicien (rapport, devis, nouvelle version).
- [x] Écran du restaurateur (R03).
- [ ] Écran de l'administration (A42).
- [ ] Prélèvements (F17).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **F16** : l'intervention démarre sur un devis `ACCEPTED` (tout de suite) ou `SCHEDULED` (au créneau `chosen_slot_id`) ; sans devis ou devis refusé ou expiré, la demande se clôt avec le seul rapport. La demande reste `IN_PROGRESS` d'ici là.
- **F17** : facturer `service_requests.travel_fee_cents` seul si `travel_fee_included = false` (dès `decided_at`), ou avec la réparation si `true` ; montants de la version en vigueur. Commission : R15.
- **F18** : le créneau choisi est une intervention planifiée ; la disponibilité du technicien sur ce créneau n'est pas vérifiée aujourd'hui.
- **F24** : rapport, versions, historique et positions de l'arrivée servent de preuves.
- **Questions ouvertes** : pièce non disponible sur place (devis sans `immediate_available` aujourd'hui), délai et conditions d'un devis rouvert (aujourd'hui 48 h de plus après la nouvelle version), qui peut décider côté client (aujourd'hui les trois rôles).
