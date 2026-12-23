# F21 : Planning technicien

- **Statut** : faite (calendrier du mois, 2026-12-10 ; disponibilités et créneaux bloqués, 2026-12-23)
- **Issue(s)** : aucune (demande directe du propriétaire)
- **Dépend de** : F11 (horaires, absences), F18 (interventions planifiées)
- **Utilisée par / prévue pour** : —

## Objectif
Le technicien voit dans un seul calendrier ses rendez-vous et ses indisponibilités, et bloque ou libère un créneau en touchant un jour.

## Règles métier
- Un **créneau bloqué** est une absence de F11 (`technician_calendar_blocks`, `TIME_OFF`), de quelques heures ou d'une journée. Mêmes règles : période valide, pas entièrement passée, un an au plus, annulation logique.
- **Effet** : pendant le créneau, le technicien est hors ligne, donc pas notifié, sauf s'il se remet lui-même en ligne avec le bouton (F14) ; une demande **planifiée** dont l'heure tombe dans le créneau ne lui est pas proposée. Une demande planifiée est comparée par son heure de début seulement.
- **Rendez-vous déjà pris** : ils sont maintenus. L'écran les rappelle avant de bloquer.
- Conflits entre interventions planifiées : R09 (demi-journée, 1 h 30 de marge), vérifiés à l'acceptation (F14).

## Données concernées
`technician_calendar_blocks`, `technician_availability` (F11) ; rendez-vous lus par le module `schedule` (F18). Aucune migration.

## Routes API
Aucune route propre : le front réunit `GET /v1/me/schedule` (F18) et `GET /v1/me/technician-profile/coverage` ; il écrit par `POST /v1/me/technician-profile/time-off` et `POST …/time-off/{id}/cancel` (F11).

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Calendrier (T14) | `/technicien/planning` | faits ; hors ligne : lecture seule |
| Horaires et absences (T05) | `/technicien/disponibilites` | faits ; affiche aussi les créneaux de quelques heures |

## Critères d'acceptation
- [x] Bloquer des heures ou une journée depuis le calendrier, avec un motif facultatif.
- [x] Libérer un créneau, avec retour en arrière.
- [x] Le technicien est hors ligne pendant le créneau (vérifié en base).
- [x] Les absences de T05 apparaissent dans le calendrier, et inversement.
- [x] Calendrier du restaurateur inchangé.

## Ce qu'il faut prévoir pour les fonctionnalités liées
À décider par le propriétaire, non fait :
- une proposition planifiée **déjà reçue** reste acceptable si le technicien bloque ensuite ce créneau ;
- à la diffusion, le technicien n'est pas écarté pour un conflit R09 (refus à l'acceptation seulement) ;
- propositions en attente dans le calendrier ; calendrier d'équipe pour le propriétaire d'une société (R14) ; blocage récurrent.
