# F16 : Intervention, compte rendu et clôture

- **Statut** : en cours (API faite le 2026-12-08 ; écrans du technicien et du restaurateur à faire)
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-08)
- **Dépend de** : F15 (devis accepté ou planifié), F09 (historique technique), F14 (affectation, arrivée)
- **Utilisée par / prévue pour** : F17 (facturation de la réparation à la fin), F23 (avis après la clôture), F24 (contestation : compte rendu, photos et historique comme preuves), F18 (intervention planifiée au créneau choisi)

## Objectif
Le technicien affecté réalise la réparation prévue au devis, remplit son compte rendu (travaux faits, remise en service, pièces remplacées, photos avant / après) et déclare la fin. La demande est alors clôturée et l'équipement garde une trace vérifiée dans son historique. Sans réparation (pas de devis, ou devis expiré), il clôture la demande avec son seul rapport de diagnostic ; un devis refusé clôture la demande d'office (F15, 2026-12-10).

## Règles métier
Décisions du propriétaire du 2026-12-08 :
- **Pas de validation par le restaurateur** : la fin déclarée par le technicien clôture la demande. Le restaurateur conteste ensuite (F24), dans les délais de R16 (empreinte bancaire de 48 h à partir de la fin ; contestation plus tardive possible, avec justificatifs).
- **Prix** : celui du devis accepté (version figée au démarrage, `quote_version`). La première empreinte couvre le déplacement et le diagnostic (une heure de travail comprise) ; le devis porte ensuite la main-d'œuvre et les **pièces** (lignes `PART`). Facturation : F17.
- **Démarrage** :
  - devis **accepté** (intervention immédiate) : le technicien est déjà sur place, sans code ;
  - devis **planifié** (créneau choisi) : **l'un ou l'autre suffit** (décision du propriétaire, 2026-12-09) : le **code de démarrage** donné par le restaurateur (**4 chiffres**, un par demande, créé à l'acceptation du technicien, visible du seul restaurateur), ou **10 minutes de présence** sur place (rayon et durée de `dispatch_settings`). Le code est à usage unique : celui qui a validé l'arrivée est remplacé, le restaurateur donne le nouveau au rendez-vous. Après **5 erreurs**, le code est bloqué ; le restaurateur en crée un nouveau (`POST /v1/service-requests/{id}/start-code/renew`). Sans code ni présence : `start_code_required` (422). La méthode est enregistrée (`interventions.start_method` : `CODE`, `PRESENCE` ou `IMMEDIATE`) et auditée.
  - Présence avant le démarrage planifié : positions envoyées par la page de la mission (`POST /v1/assignments/{id}/positions`) ; comptée **à partir du moment où le devis est planifié**, sans fenêtre autour du créneau (règle provisoire, voir `regles-a-valider.md`). État dans `assignment.scheduled_start`. La présence acquise ne suffit que si le technicien est **encore sur place** au démarrage : dernière position dans le rayon, datée de moins de **2 minutes** (deux envois de la page, `START_PRESENCE_FRESH_MS`) ; une position hors du rayon la remet à zéro. La page continue donc d'envoyer la position après la présence acquise.
- **Compte rendu** : travaux faits (obligatoire), équipement remis en service (oui / non, obligatoire), remarque (facultative), pièces remplacées (désignation, référence, quantité ; préremplies avec les lignes `PART` du devis ; sans prix). Modifiable autant que voulu jusqu'à la fin, **figé** ensuite (API et RLS).
- **Photos** avant / après : images seulement (JPEG, PNG, WebP, HEIC), 10 Mo, 20 au plus ; fichiers de l'organisation du technicien, lisibles par l'organisation cliente. Retirables avant la fin (fichier conservé). Facultatives.
- **Fin** : compte rendu complet exigé. Effets, dans une seule transaction : intervention `COMPLETED`, demande `COMPLETED`, affectation `COMPLETED` (date de fin), entrée **`VERIFIED`** dans l'historique de l'équipement (`PART_REPLACEMENT` s'il y a des pièces, sinon `REPAIR`, rattachée à l'intervention), journal d'audit ; le restaurateur est prévenu (notification et e-mail).
- **Clôture avec le seul rapport** : possible sans devis, ou devis `EXPIRED` (un devis `REFUSED` a déjà clôturé la demande), après le rapport de diagnostic. Entrée `VERIFIED` de type `BREAKDOWN` (le constat du rapport). Un devis expiré ne peut plus être rouvert ensuite.
- **Relance (R22)** : intervention démarrée depuis **3 h** et non terminée : le technicien est relancé (notification et e-mail), puis toutes les 3 h (worker, file `interventions`, passage toutes les 5 minutes). Le versement au technicien n'est fait qu'à la clôture (F17).
- **Pièce hors devis (R21)** : autorisée ; la liste des pièces est libre, sans prix.
- **Après la clôture** : l'équipement est libéré (une nouvelle demande est possible) ; plus aucune décision sur le devis (`request_closed`) ; le technicien garde la lecture de l'intervention mais plus celle de la demande.

## Données concernées
Migrations `f16_statuses`, `f16_reminders` (colonnes `reminders_sent`, `last_reminder_at`, politique du contexte système sur `interventions`) (valeurs `COMPLETED` des statuts de demande et d'affectation, seules : une valeur d'énumération ajoutée ne sert pas dans la même transaction) et `f16_interventions` : tables `quote_start_codes` (inutilisée depuis le 2026-12-09, suppression à valider), `interventions`, `intervention_photos`, colonne `equipment_history_entries.intervention_id`, index « une demande ouverte par équipement » recréé (clôture exclue). Migration `start_codes` (2026-12-09) : table `assignment_start_codes`, colonnes `assignments.arrival_method`, `start_on_site_since`, `start_presence_confirmed_at`, `interventions.start_method`, fonction `app.check_assignment_start_code`. Détail : `../architecture/modele-donnees.md`. Contexte système `interventions` : `../architecture/decisions/0014-contexte-systeme-interventions.md`.

- **Rétention (2026-12-21, ADR 0025)** : les photos avant et après sont effacées du stockage 7 jours après la clôture ou l'annulation de la demande (ou 7 jours après leur envoi s'il est plus tardif) ; la fiche reste, le téléchargement répond 410 `media_expired` et l'API renvoie `expired: true`. Tâche `media-retention` du worker, chaque nuit.

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| GET | `/v1/assignments/{id}/intervention` | `assignment.read` | faite |
| POST | `/v1/assignments/{id}/intervention` | `intervention.update` (technicien affecté) | faite |
| PUT | `/v1/assignments/{id}/intervention/report` | `intervention.update` | faite |
| POST | `/v1/assignments/{id}/intervention/photos`, `…/photos/{photoId}/remove` | `intervention.update` | faite |
| GET | `/v1/assignments/{id}/intervention/photos/{photoId}/download` | `assignment.read` | faite |
| POST | `/v1/assignments/{id}/intervention/complete` | `intervention.update` | faite |
| POST | `/v1/assignments/{id}/close` | `intervention.update` | faite |
| GET | `/v1/service-requests/{id}/intervention`, `…/photos/{photoId}/download` | `intervention.read` | faite |
| POST | `/v1/quotes/{id}/renew-start-code` | `quote.approve` | faite (gardée pour compatibilité ; remplacée par `/v1/service-requests/{id}/start-code/renew`) |
| GET / POST | `/v1/service-requests/{id}/start-code`, `…/start-code/renew` | `request.read` | faites (2026-12-09) |
| GET | `/v1/me/interventions`, `/v1/me/interventions/{id}` (historique du technicien : missions terminées, résumé de la demande sans contact ni consignes d'accès) | connecté | faite (2026-12-10) |
| GET | `/v1/service-requests/{id}/final-price` (prix final : déplacement + devis réalisé, version figée au démarrage ; déplacement seul si clôture avec le rapport) | `request.read` | faite (2026-12-10) |

`Idempotency-Key` accepté sur l'ajout de photo, la fin et la clôture.

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Intervention (technicien) : démarrage (code ou présence), compte rendu, photos, fin, clôture avec le rapport | `/technicien/affectations/{id}` (T13) | fait (2026-12-08) : squelette, « Aucune pièce », messages de l'API, toasts ; vue en lecture après la fin |
| Code de démarrage, compte rendu et photos (restaurateur) | `/demandes/{id}` (R03) | fait (2026-12-08 ; code déplacé dans le bloc « Technicien » le 2026-12-09) : code bloqué signalé, nouveau code, compte rendu et photos |
| Entrée vérifiée dans l'historique de l'équipement | `/equipements/{id}` (R12) | fait (mention « Vérifié ») |

La fin et la clôture préviennent le restaurateur : confirmées en ligne, jamais mises en file (ADR 0013).

## Critères d'acceptation
- [x] Démarrage immédiat sans code ; refusé avant la décision du restaurateur ; une seule fois (e2e `interventions.e2e-spec.ts`).
- [x] Démarrage planifié : code exigé, jamais renvoyé au technicien, 5 erreurs bloquent, nouveau code.
- [x] Compte rendu et photos (image seulement) ; fin refusée sans compte rendu complet ; compte rendu figé après.
- [x] Fin : demande et affectation clôturées, entrée `VERIFIED` rattachée, notification, audit, équipement libéré.
- [x] Devis refusé : demande clôturée d'office, technicien désaffecté ; refusée avec un devis en attente ; plus de réouverture.
- [x] Isolation : une autre organisation ne voit ni intervention, ni photos, ni codes (API et RLS).
- [x] Relance toutes les 3 h, une seule par période (e2e).
- [x] Écrans du technicien et du restaurateur (testés dans le navigateur à 360 et 1440 px, fausse API).
- [x] Après la clôture, la fiche de la demande garde le technicien, le rapport et le devis (`assignment` inclut l'affectation terminée ; e2e).
- [ ] Analyse antivirus des photos avant leur ouverture à l'organisation cliente (ADR 0008) : **à faire**, photos réécrites au dépôt (ADR 0028, lot 1, 2026-12-23) ; HEIC : analyse codée, à mettre en service (`apps/file-scanner/README.md`).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **F17** : aucun versement au technicien avant la clôture (R22) ; facturer la réparation à `interventions.completed_at` (version `quote_version` du devis) ; capture de l'empreinte 48 h après sans contestation (R16).
- **F24** : contestation ouverte à partir de `completed_at` ; preuves : compte rendu, photos, positions de l'arrivée, historique du devis.
- **F23** : avis possible sur une demande `COMPLETED`.
- **F18** : le créneau choisi n'est pas vérifié contre l'agenda du technicien ; le code ne limite pas l'heure de démarrage.
- **Devis expiré** (R22, 2026-12-15) : la demande est clôturée pour de bon par le passage périodique des devis (`QuotesService.sweep`, contexte `interventions`) : demande `COMPLETED` (auteur vide), affectation terminée, constat du diagnostic dans l'historique de l'équipement (auteur : le technicien), audit `service_request.closed` ; idempotent, repris au passage suivant en cas d'échec.
