# F14 : Matching, diffusion et choix du technicien

- **Statut** : faite en partie (API : diffusion, propositions, affectation, relance plus chère, bouton en ligne, départ et arrivée sur place, lecture de la demande et des pièces jointes par le technicien affecté ; écrans du technicien et du restaurateur faits le 2026-12-07, écrans de l'administration faits le 2026-12-08 ; **refonte de la diffusion le 2026-12-10** : vagues d'au moins 10 min, demandes visibles par tous les compatibles, présence en ligne par horaires ou bouton, commission). **Retard et désistement (R24, 2026-12-15)** : heure d'arrivée prévue au départ, contrôle du retard, « Êtes-vous toujours en route ? », désistement déclaré ou constaté avec relance sur toutes les zones, annulation sans frais par le restaurateur quand le technicien est en retard. Restent : frais d'annulation après affectation hors retard (R24, montants à préciser), technicien qui n'appuie jamais sur « Je pars ».
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-04)
- **Dépend de** : F11 (compétences, zones, disponibilités), F13 (demande envoyée, frais figés), F12 (notifications)
- **Utilisée par / prévue pour** : F15 (devis du technicien affecté), F16 (intervention), F17 (paiement du déplacement), F22 (messagerie), F26 (matching avancé)

## Objectif
Une demande envoyée est proposée automatiquement aux techniciens compatibles, par **vagues** de plus en plus éloignées. Le **premier technicien qui accepte** obtient la demande. Si une demande urgente ne trouve personne, le restaurateur peut la relancer plus chère.

## Décisions du propriétaire (2026-12-04)
- **R07** : le restaurateur n'a **pas de droit de regard** sur le technicien qui accepte : le premier qui accepte obtient la mission.
- **Bouton en ligne / hors ligne** du technicien : hors ligne, il **reçoit quand même les propositions** (visibles dans sa liste) mais **sans notification**. L'exception « urgence sans technicien » de cette décision a été **retirée le 2026-12-10** (voir ci-dessous).
- **Relance plus chère (R02)** : demande urgente, aucune réponse après **deux vagues** (zones A et B) : au lancement de la vague C, on propose **en même temps** au restaurateur de relancer plus cher (**+15 à 20 %** ; 15 % par défaut, modifiable par l'administration). S'il accepte, la recherche **repart de la zone A** au nouveau prix.
- **Arrivée sur place (R05)** : acquise seulement si le technicien reste **à 200 m au plus de l'établissement pendant plus de 10 minutes**. L'adaptation à la précision GPS est une proposition non validée : non appliquée.
- **Code de démarrage (2026-12-09)** : la présence de 10 minutes **ou** un code aléatoire à **4 chiffres** donné par le restaurateur suffit. Le code est créé à l'acceptation, visible dès lors du seul restaurateur (R03).
- **Refonte de la diffusion (2026-12-10)** :
  - une vague dure **au moins 10 minutes**, même sans technicien : d'autres peuvent passer en ligne pendant ce temps ; après la vague C sans preneur, la demande passe à `NO_TECHNICIAN` et le restaurateur peut la **relancer** ou la **supprimer** (F13) ;
  - **tous les techniciens compatibles voient la demande dès le départ** (y compris ceux des zones suivantes et ceux hors ligne) ; les vagues ne décident que **qui est notifié** ;
  - **en ligne** : automatiquement pendant ses horaires déclarés (le bouton permet une **pause jusqu'à la fin du créneau**) ; hors de ses horaires, le bouton le met en ligne pour **30 minutes**, prolongées de 30 minutes par son activité dans l'application tant que la fenêtre court (une fenêtre expirée n'est jamais rétablie) ;
  - un technicien en ligne est notifié dès que la vague atteint sa zone (y compris s'il passe en ligne pendant la vague) ; **hors ligne, jamais notifié** (l'exception « urgence en vague C ou relancée » est supprimée) ; il voit les demandes mais doit **passer en ligne pour accepter** ;
  - le technicien voit le **montant qu'il perçoit** : frais de déplacement moins la commission de la plateforme (paramètre, **0 % pour l'instant**, R15).
- **Délais (R04)** : la diffusion avance par vagues dont la durée dépend de l'urgence (paramètres modifiables) ; la prise en compte du nombre de techniciens en ligne viendra avec F26.

## Règles métier
- **Lancement** : à l'envoi de la demande (F13), puis chaque minute par le worker. Le traitement est idempotent (une demande verrouillée à la fois).
- **Candidats** : `app.find_technician_candidates` (F11) : dossier accepté, disponible, compétent pour le type (ou la catégorie) de l'équipement, adresse dans son rayon ou son département couvert, pas d'absence au moment visé (maintenant ; créneau pour une demande planifiée). Les **horaires** ne sont vérifiés que pour une demande planifiée (paramètre `p_check_hours`) : pour une demande immédiate, c'est la présence en ligne qui compte.
- **Propositions** : à l'ouverture de la recherche, **chaque candidat compatible** (toutes zones) reçoit une proposition, avec sa zone (`zone`) et le montant qu'il percevrait (`technician_fee_cents` = frais × (100 − commission) / 100, figé). Une proposition par technicien et par **génération de recherche** (`search_generation`) ; les nouveaux candidats sont ajoutés à chaque passage.
- **Présence** (`app.technician_presence`) : en ligne si, au moment donné, **dans un créneau de ses horaires** (heure de Paris), sans absence ni pause (`offline_until`), **ou** si `online_until` est dans le futur (bouton). Un technicien sans horaires déclarés n'est en ligne que par le bouton.
- **Zones** selon la distance technicien → établissement : **A** ≤ 10 km, **B** ≤ 25 km, **C** au-delà (et distance inconnue). Paramètres `zone_a_km`, `zone_b_km`.
- **Vagues** : A, puis B, puis C. Elles sont **cumulatives** : la vague B notifie les zones A et B, la vague C tout le monde. Chaque vague dure toute sa durée, **même sans technicien** (au moins 10 minutes).
- **Notification** (`offer.notified`, `notified_at`) : quand la zone de la proposition est atteinte et que le technicien est en ligne. S'il passe en ligne plus tard (bouton ou début de créneau), il est notifié au passage suivant, pour les demandes dont la vague a atteint sa zone.
- **Durée d'une vague** : urgente 10 min, normale 40 min ; planifiée 6 h, réduite pour finir 24 h avant le créneau, jamais plus courte qu'une vague urgente ni que **10 minutes**.
- **Notifications des techniciens** (`offer.received`, lien `/technicien/propositions/{id}` ; e-mail pour une urgence ; texte « Vous percevez X pour le déplacement ») : seulement aux techniciens **en ligne**, zone atteinte.
- **Relance plus chère** (demandes urgentes seulement) : proposée une seule fois, au lancement de la vague C (`price_increase.status = PROPOSED`, notification `service_request.price_increase_proposed` avec e-mail). Le restaurateur (`request.create`) :
  - **accepte** : les frais de déplacement deviennent `arrondi_à_l'euro(frais x (100 + %) / 100)` (sans les bornes du barème), le détail est ajouté à `pricing_snapshot.price_increase` ; la génération de recherche est incrémentée : la vague en cours est close (`SUPERSEDED`), les propositions en attente sont retirées (`WITHDRAWN`) et la recherche repart en zone A au nouveau prix, avec de nouvelles propositions. Possible aussi après `NO_TECHNICIAN` (la demande repasse à `SUBMITTED`) ;
  - **refuse** : la recherche continue jusqu'à la fin de la vague C.
  - Sinon : `no_price_increase_proposed` (409).
- **Fin sans technicien** : à la fin de la vague C (ou C relancée), la demande passe à **`NO_TECHNICIAN`**, les propositions en attente expirent, le créateur est prévenu (`service_request.no_technician`, e-mail, qui propose de relancer ou de supprimer) ; **aucun frais** pour lui (R02). L'**administration** est prévenue (`admin.service_request_no_technician`, sans e-mail : comptes `SUPER_ADMIN` ou ayant `admin:dispatch.manage`). Dédommagement du restaurateur à prévoir (F17, F25). Le restaurateur peut alors la **relancer** (F13 : `POST /v1/service-requests/{id}/relaunch`, frais recalculés au barème du moment, nouvelle génération, recherche depuis la zone A) ou la **supprimer** (`DELETE /v1/service-requests/{id}`) ; une urgence peut encore être relancée plus cher si ce n'est pas déjà fait.
- **Acceptation** (`offer.respond`, dossier accepté sinon `technician_not_verified` 403 ; **technicien en ligne**, vérifié dans la transaction, sinon `technician_offline` 409 « Passez en ligne pour accepter cette demande ») : le montant perçu (`technician_fee_cents`) est copié sur l'affectation ; affectation **atomique** (verrou de la demande, index unique « une affectation active par demande ») ; la demande passe à **`ASSIGNED`** (historique : auteur = technicien), les autres propositions passent à `TAKEN`, la vague est close (`ACCEPTED`), le créateur est prévenu (`service_request.assigned`, e-mail, prénom et initiale du technicien). Proposition plus en attente ou demande plus disponible : `offer_not_available` (409).
- **Planning (R08, R09, 2026-12-10)**, vérifié à l'acceptation (`technician_schedule_conflict`, 409) à partir des interventions planifiées encore ouvertes du technicien (demande planifiée dès l'envoi, ou devis planifié) :
  - demande **planifiée** : refusée s'il a déjà une intervention planifiée sur la **même demi-journée** (heure de Paris, matin avant 13 h ; découpage provisoire) ;
  - demande **normale ou urgente** : refusée dans les **1 h 30** qui précèdent une intervention planifiée et tant que celle-ci n'est pas clôturée.
  La proposition reste visible ; le technicien n'en est pas encore écarté à la diffusion (à affiner avec F21).
- **Refus** : la proposition passe à `DECLINED` ; la diffusion continue.
- **Ce que voit le technicien** : avant acceptation, urgence, date planifiée, description, équipement (type, marque, modèle, puissance, problèmes connus, caractéristiques), **ville et code postal**, distance, frais de déplacement et **montant qu'il perçoit** (`technician_fee_cents`) ; **après acceptation** seulement, nom de l'établissement, adresse, contact et consignes d'accès, fiche complète de l'équipement. Pas de pièces jointes pour l'instant.
- **Ce que voit le restaurateur** (détail de la demande) : `price_increase`, `assignment` (technicien affecté), `dispatch` (vague en cours : numéro, zone, fin) ; jamais la liste des propositions.
- **Annulation** : possible en `DRAFT`, `SUBMITTED` et `NO_TECHNICIAN` ; la vague est close (`CANCELLED`), les propositions retirées. Après affectation : à définir (R01, R05).
- **Paramètres** (`GET` / `PUT /v1/admin/dispatch-settings`, `admin:dispatch.manage`) : zones (1 ≤ A < B ≤ 200 km, sinon `invalid_dispatch_zones`), durées des vagues (1 à 1 440 min ; planifiée 1 à 10 080), arrêt avant créneau (0 à 168 h), hausse de relance (1 à 100 %), commission sur le déplacement (`travel_fee_commission_percent`, 0 à 100 %, défaut 0, facultative au `PUT` : valeur conservée si absente), rayon d'arrivée (`arrival_radius_m`, 50 à 2 000 m, défaut 200) et durée de présence (`arrival_minutes`, 1 à 120 min, défaut 10). Chaque modification crée une version, auditée (`dispatch_settings.updated`).
- **Affectations du technicien** (`GET /v1/me/assignments`, `GET /v1/assignments/{id}`, `assignment.read`) : demande complète (adresse, contact, consignes, équipement, description, pièces jointes avec lien de téléchargement), état du départ et de l'arrivée, dernière distance, actions permises (`start_travel`, `send_position`, `enter_start_code`), méthode d'arrivée (`arrival.method` : `PRESENCE` ou `CODE`), présence avant un démarrage planifié (`scheduled_start`, F16). Seul le technicien affecté y accède (`not_assigned_technician` 403) ; une autre organisation reçoit 404 (`assignment_not_found`). La lecture passe par des politiques RLS dédiées au technicien d'une affectation **active** (migration `f14_arrival`).
- **Départ** (`POST /v1/assignments/{id}/start-travel`, `assignment.update`) : facultatif, une fois (`travel_already_started` 409), avant l'arrivée (`already_arrived` 409) ; le restaurateur est prévenu (`service_request.technician_on_the_way`).
- **Positions** (`POST /v1/assignments/{id}/positions`, `assignment.update`) : latitude, longitude, précision facultative (m). L'heure est celle du serveur. Chaque position est enregistrée avec sa distance à l'établissement (à vol d'oiseau) :
  - hors du rayon : la présence en cours est interrompue ;
  - dans le rayon : la présence commence (ou continue) ;
  - l'arrivée est **acquise** quand une position dans le rayon arrive au moins `arrival_minutes` après le début de la présence, sans position hors du rayon entre les deux. L'application doit donc envoyer des positions régulièrement (aucun écart maximal n'est imposé aujourd'hui).
  - À l'arrivée : `arrived_at` = début de la présence, `arrival_confirmed_at` = heure de la position qui valide ; la demande passe à **`IN_PROGRESS`** (historique : auteur = technicien) ; le déplacement est dû (R01) ; audit `assignment.arrived` ; le restaurateur est prévenu (`service_request.technician_arrived`, e-mail).
  - Établissement non géocodé : `establishment_not_located` (409, le message propose le code) ; positions après l'arrivée : `already_arrived` (409), sauf pendant l'attente d'un démarrage planifié (F16). La précision est enregistrée, pas encore utilisée.
- **Arrivée par code** (`POST /v1/assignments/{id}/arrival-code`, `assignment.update`, corps `{ code }` à 4 chiffres) : confirme l'arrivée tout de suite, avant ou après le départ, avec les mêmes effets que l'arrivée par présence (`arrival_method` = `CODE`, sans distance). Code faux : `start_code_invalid` (422) ; après **5 erreurs** : `start_code_locked` (409), le restaurateur crée un nouveau code. Le code est à **usage unique** : il est remplacé dès qu'il a servi (le technicien ne peut pas le réutiliser pour démarrer une intervention planifiée). Vérification par la fonction `SECURITY DEFINER` `app.check_assignment_start_code`, qui ne renvoie jamais le code au technicien.
- **Code vu par le restaurateur** (`GET /v1/service-requests/{id}/start-code`, `POST …/start-code/renew`, `request.read`) : `{ start_code: { code, locked, purpose, presence_minutes, allowed_actions } | null }` ; `purpose` = `ARRIVAL` avant l'arrivée, `SCHEDULED_START` pour une intervention planifiée pas encore démarrée ; `null` quand le code ne sert plus. Nouveau code : erreurs remises à zéro ; `start_code_not_needed` (409) s'il ne sert plus ; `organization_suspended` (409).
- **Bouton en ligne** (`PUT /v1/me/technician-profile/online-status`, `{ online }`) : `true` lève une pause et, hors horaires, ouvre 30 minutes en ligne ; `false` ferme la fenêtre du bouton et, pendant un créneau, met en pause jusqu'à sa fin. Lecture : `{ online, source: HOURS | BUTTON | null, until, paused_until, changed_at }`. **Signal d'activité** (`POST /v1/me/technician-profile/presence`, envoyé par l'application toutes les 5 minutes tant qu'elle est visible) : repousse à 30 minutes une fenêtre du bouton encore ouverte, sans jamais en rouvrir une.
- **Audit** : `assignment.created` (acceptation d'une proposition), `assignment.arrived` (avec la méthode).
- **Isolation** (ADR 0011) : la diffusion tourne dans le contexte système `dispatch` ; l'organisation cliente ne voit jamais les propositions ; un technicien ne voit que les siennes (404 `offer_not_found` sinon).

### Techniciens favoris (2026-12-18, décision du propriétaire)

- Le restaurateur ajoute aux favoris de son organisation un technicien qui l'a déjà servie (fiche du technicien, R03) et les retrouve dans « Organisation » (R30).
- Un favori **compatible** (compétence, zone, absences : mêmes conditions que les autres) et **en ligne** est prévenu dès la **première vague** des demandes de l'organisation, quelle que soit sa zone (`shouldNotify(..., favorite)`). Sa proposition garde sa zone et ses frais ; hors ligne, il n'est pas prévenu.

## Données concernées
Migration `f14_dispatch` : `dispatch_settings`, `dispatch_rounds`, `technician_offers`, `assignments` ; colonnes `price_increase_*` de `service_requests`, statuts `ASSIGNED` et `NO_TECHNICIAN` ; `is_online`, `online_changed_at` de `technician_profiles`. Migration `dispatch_rework` (2026-12-10) : `online_until`, `offline_until` (`technician_profiles`), `travel_fee_commission_percent` (`dispatch_settings`), `generation` et `technician_fee_cents` (`dispatch_rounds`), `zone`, `notified_at`, `technician_fee_cents` (`technician_offers`), `technician_fee_cents` (`assignments`), `search_generation`, `deleted_at`, `deleted_by` (`service_requests`) ; fonction `app.technician_presence` ; paramètre `p_check_hours` de `app.find_technician_candidates`. `is_online` n'est plus lu (suppression à valider). Migration `f14_arrival` : statut `IN_PROGRESS`, colonnes d'arrivée de `assignments` et de `dispatch_settings`, table `assignment_positions`, lecture de la demande par le technicien affecté. Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/me/offers?status=` | connecté (ses propositions) | faite |
| GET | `/v1/me/mission-map` | connecté (ses propositions en attente et missions en cours, positions exactes) | faite (2026-12-15) |
| GET | `/v1/offers/{id}` | `offer.read` | faite |
| POST | `/v1/offers/{id}/accept` | `offer.respond` | faite |
| POST | `/v1/offers/{id}/decline` | `offer.respond` | faite |
| POST | `/v1/service-requests/{id}/price-increase/accept` | `request.create` | faite |
| POST | `/v1/service-requests/{id}/price-increase/decline` | `request.create` | faite |
| GET / PUT | `/v1/me/technician-profile/online-status` | connecté (technicien) | faite |
| POST | `/v1/me/technician-profile/presence` (signal d'activité) | connecté (technicien) | faite (2026-12-10) |
| GET / PUT | `/v1/admin/dispatch-settings` | `admin:dispatch.manage` | faite |
| GET | `/v1/me/assignments` | connecté (ses affectations) | faite |
| GET | `/v1/assignments/{id}` | `assignment.read` | faite |
| GET | `/v1/assignments/{id}/attachments/{attachmentId}/download` | `assignment.read` | faite |
| POST | `/v1/assignments/{id}/start-travel` | `assignment.update` | faite |
| POST | `/v1/assignments/{id}/positions` (arrivée, R05) | `assignment.update` | faite |
| POST | `/v1/assignments/{id}/arrival-code` (arrivée par le code du restaurateur) | `assignment.update` | faite |
| GET | `/v1/service-requests/{id}/start-code` | `request.read` | faite |
| POST | `/v1/service-requests/{id}/start-code/renew` | `request.read` | faite |
| POST | `/v1/assignments/{id}/withdraw` (désistement, 204 ; 409 `already_arrived` ou `assignment_ended`) | `assignment.update` | faite (R24) |
| POST | `/v1/assignments/{id}/confirm-on-the-way` (réponse à « toujours en route ? », position facultative ; 409 `no_late_check`) | `assignment.update` | faite (R24) |

Idempotence : en-tête facultatif `Idempotency-Key` sur la acceptation d'une proposition ; même clé et même requête = réponse enregistrée rejouée, sans nouvel effet (`../architecture/api.md`).

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Propositions du technicien, bouton en ligne / hors ligne | `/technicien/propositions` (T10, `../web/pages-technicien.md`) | faits (chargement en squelette, vide, erreur, confirmation) ; lisible hors ligne, relue toutes les 30 s |
| Détail d'une proposition (accepter, décliner) | `/technicien/propositions/{id}` (T11) | faits (chargement en squelette, vide, erreur, confirmation) ; « pris par un autre » |
| Suivi de la recherche (écran d'attente animé, suivi automatique par empreinte d'état, toutes les 4 s pendant la recherche, 2026-12-10) et relance plus chère (restaurateur) | `/demandes/{id}` (R03, `../web/pages-restaurateur.md`) | faite |
| Affectations du technicien : départ, envoi des positions, arrivée (présence ou code du client) | `/technicien/affectations` (T12), `/technicien/affectations/{id}` (T13) | faits (chargement en squelette, vide, erreur, confirmation) ; position toutes les minutes, page ouverte ; champ « Code du client » |
| Code de démarrage à donner au technicien | `/demandes/{id}` (R03, bloc « Technicien ») | fait (2026-12-09) : code en gros chiffres, blocage signalé, nouveau code |
| Paramètres de diffusion (administration) | `/admin/diffusion` (A41) | faite (2026-12-08) ; commission ajoutée le 2026-12-10 |

## Critères d'acceptation
- [x] Vagues A, B, C cumulatives, chacune d'au moins 10 minutes même vide ; tous les compatibles voient la demande dès le départ (e2e `dispatch.e2e-spec.ts`).
- [x] Technicien hors ligne : proposition visible sans notification ; acceptation refusée (`technician_offline`) ; notifié dès qu'il passe en ligne si sa zone est atteinte.
- [x] Présence : en ligne pendant ses horaires (pause possible jusqu'à la fin du créneau) ; hors horaires, 30 minutes par le bouton, prolongées par l'activité.
- [x] Montant perçu = frais moins la commission ; copié sur l'affectation.
- [x] Demande sans technicien relancée (nouveaux frais, nouvelle génération) ou supprimée.
- [x] Relance proposée au lancement de la vague C d'une urgence ; acceptée : nouveaux frais, recherche repartie en zone A, anciennes propositions retirées.
- [x] Premier qui accepte : demande `ASSIGNED`, second refusé (409), autres propositions `TAKEN`.
- [x] Demande normale sans preneur : `NO_TECHNICIAN`, propositions expirées, annulation possible.
- [x] Passage périodique (`sweep`) : reprend les vagues terminées.
- [x] Isolation : le client et les autres techniciens ne voient pas les propositions (API et RLS).
- [x] Technicien affecté : lit la demande, ses pièces jointes ; un confrère et une autre organisation non (e2e `on-site.e2e-spec.ts`).
- [x] Départ signalé une fois ; arrivée acquise après 10 min dans le rayon, présence interrompue par une position hors du rayon ; demande `IN_PROGRESS`, audit et notification.
- [x] Arrivée acquise tout de suite avec le code à 4 chiffres du restaurateur ; code lu par le seul restaurateur, à usage unique, bloqué après 5 erreurs, renouvelable.
- [x] Désistement (déclaré ou constaté après retard), relance sur toutes les zones sans frais en plus, aucun frais de déplacement pour le technicien qui se désiste (R24, 2026-12-15).
- [x] Annulation sans frais par le restaurateur quand le technicien a dépassé son heure d'arrivée prévue (R24).
- [ ] Frais d'annulation après affectation dans les autres cas (R24 : montants à préciser).
- [x] Écrans du technicien (interrupteur en ligne, T10 à T13).
- [x] Écrans du restaurateur (R03) et de l'administration (A41).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **F15** (faite en partie) : rapport et devis après l'arrivée confirmée (`AssignmentsService.requireArrived`).
- **F16** : l'intervention part d'une demande `IN_PROGRESS`.
- **F24** : les positions (`assignment_positions`) prouvent le déplacement en cas de contestation. **Conservation (R05 g, mise en place le 2026-12-13)** : effacées **48 h après la fin** de l'affectation (`ended_at`, clôture ou désistement), jamais pendant qu'elle est en cours ; tâche horaire `positions-purge` du worker (file « dispatch », minute 40, heure de Paris), fonction `app.purge_assignment_positions()` (`SECURITY DEFINER`, `app_runtime` n'a pas `DELETE`). Un litige ouvert (R16, F24) devra suspendre l'effacement.
- **R05** : adaptation du rayon à la précision GPS (proposée, non validée) ; écart maximal entre deux positions ; établissement non géocodé.
- **F17** : frais de déplacement à facturer = `service_requests.travel_fee_cents` (relance comprise) ; montant reversé au technicien = `assignments.technician_fee_cents`.
- **F26** : durées de vague selon l'heure et le nombre de techniciens en ligne (`is_online`), classement des candidats ; suppression de la colonne `is_online`, plus lue (validation humaine requise).
- **Mini-carte (2026-12-15)** : `MissionMapService` (`mission-map.service.ts`) lit les propositions `PENDING` du technicien (demande encore `SUBMITTED`) et ses affectations `ACTIVE`, la position figée dans `establishment_snapshot` (contexte `dispatch`), et le centre : position envoyée ou point de départ de `technician_service_areas` ; au plus 100 de chaque, triées par distance ; `in_zone` : distance à `zone_center` ≤ rayon de la zone ; `zone_center` est la position envoyée (la zone suit le technicien, 2026-12-16) ou, avec `zone=START`, le point de départ (2026-12-16, demande du propriétaire : le technicien déjà éloigné de chez lui garde sa zone d'origine) ; `distance_km` reste mesurée depuis le technicien. Positions **exactes**, même avant acceptation (décision du propriétaire) ; ni nom ni adresse. Chaque point porte aussi le **montant perçu** (`technician_fee_cents` : figé sur la proposition ou l'affectation, sinon frais de déplacement de la demande) ; la réponse donne le **point de départ** (`start`), toujours, même centrée sur la position (2026-12-17). Écran : T10 seulement depuis le 2026-12-17 (`../web/pages-technicien.md`), fond de carte OpenFreeMap (ADR 0015).
- **Retard et désistement (R24, 2026-12-15)** : `POST /v1/assignments/{id}/start-travel` accepte une position facultative (`{ "position": { latitude, longitude, accuracy_m } }`) ; l'API fixe `expected_arrival_at` (trajet estimé à vol d'oiseau × détour, à vitesse moyenne, + marge ; paramètres `travel_detour_percent` 130, `travel_speed_kmh` 40, `arrival_margin_minutes` 15, `arrival_margin_percent` 50, `late_reply_minutes` 10 dans les paramètres de diffusion). La tâche `arrival-watch` (file « dispatch », chaque minute, `assignments.watchArrivals`) examine les affectations en route dont l'heure est dépassée : rapprochement d'au moins 300 m (position de moins de 2 min) : nouvelle heure, `late_since` posé, restaurateur prévenu (`service_request.technician_late`) ; sinon question « Êtes-vous toujours en route ? » (`late_check_at`, notification `assignment.late_check` au technicien, e-mail) ; sans réponse ni progrès après le délai : fin `NO_SHOW`. Fin d'une affectation (`end_reason` : `WITHDRAWN`, `NO_SHOW`, `CUSTOMER_CANCELLED`) : la demande repasse `SUBMITTED`, génération + 1, `search_start_zone = 'C'` (toutes les zones d'emblée, aucune hausse proposée ; remis à null par une relance ou une hausse acceptée), le technicien parti est exclu des nouvelles propositions, audit `assignment.ended`, notifications `service_request.technician_withdrawn` (client) et `assignment.no_show` (technicien). Restaurateur : `cancel` permis sur une demande `ASSIGNED` dès que l'heure prévue est dépassée (sans frais) ; l'annulation met fin à l'affectation (`CUSTOMER_CANCELLED`, technicien prévenu par `assignment.cancelled`). Le détail de l'affectation porte `lateness { expected_arrival_at, late_since, reply_before }` et les actions `confirm_on_the_way`, `withdraw` ; celui de la demande, `assignment.expected_arrival_at` et `late_since`.
- **Annulation après affectation hors retard** : frais à préciser (R24).
