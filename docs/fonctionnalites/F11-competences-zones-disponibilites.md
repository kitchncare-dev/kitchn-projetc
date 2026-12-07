# F11 : Compétences, zones et disponibilités des techniciens

- **Statut** : faite (API ; écrans du technicien faits le 2026-12-07 : profil, compétences, zone sans carte, horaires et absences ; écran d'administration à faire). Clé Google Maps à poser par Terraform avant le déploiement (ADR 0009).
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-03)
- **Dépend de** : F07 (catalogue), F10 (dossier technicien)
- **Utilisée par / prévue pour** : F14 (recherche des techniciens compatibles), F18 (interventions planifiées), F21 (planning)

## Objectif
Un technicien déclare ce qu'il sait réparer (catégories et types du catalogue), où il intervient (adresse de départ et rayon, départements entiers) et quand (disponible ou non, horaires habituels, absences). L'API sait ensuite retrouver les techniciens compatibles avec une demande (F14).

## Décisions du propriétaire (2026-12-03)
- **R13** : France métropolitaine uniquement au lancement.
- **Zone** : rayon autour d'une adresse, **plus** des départements couverts en entier.
- **Géocodage** : Google Maps Geocoding (ADR 0009).
- **Compétences** : catégories du catalogue (Chaud, Froid et sous-catégories) **et** types d'équipement.

## Règles métier
- **Compétences** (`PUT /v1/me/technician-profile/skills`) : remplacement de l'ensemble (`category_ids`, `equipment_type_ids`). Une catégorie couvre ses sous-catégories et tous leurs types (cocher « Froid » couvre tout le froid). Seuls les catégories et types proposés (actifs, branche active) sont acceptés (`unknown_skill`, 422). Une compétence décochée est retirée logiquement (`removed_at`) et réactivée si elle est recochée.
- **Zone** (`PUT /v1/me/technician-profile/service-area`) : adresse de départ, `radius_km` de 1 à 200, `department_codes` facultatifs (01 à 95, 2A, 2B). L'adresse est géocodée (Google, ADR 0009) :
  - code postal hors métropole (outre-mer, Monaco) : `unsupported_territory` (422) ;
  - adresse introuvable ou trop vague : `address_not_found` (422) ;
  - service de géocodage indisponible ou non configuré : `geocoding_unavailable` (503).
  Le département de l'adresse est déduit du code postal (Corse : 200xx-201xx → 2A, 202xx-206xx → 2B). Le rayon ne couvre pas automatiquement tout le département de départ : il faut le cocher.
- **Disponibilité** (`PUT /v1/me/technician-profile/availability`) : interrupteur `is_available` (sans effet tant que le dossier n'est pas accepté) et horaires habituels en heure de Paris (`weekday` 1 = lundi … 7, `start` / `end` `HH:MM`, fin jusqu'à `24:00`). Au plus 21 créneaux, sans chevauchement dans une journée (`invalid_weekly_hours`, 422). **Liste vide = pas d'horaires fixes** : disponible à toute heure quand l'interrupteur est activé.
- **Absences** (`/v1/me/technician-profile/time-off`) : période (`starts_at` < `ends_at`, `invalid_period`), pas entièrement passée (`period_in_past`), un an au plus (`period_too_long`), motif facultatif. Annulation logique d'une absence en cours ou à venir (`time_off_not_cancellable`, 409, si déjà annulée ou terminée).
- **Quand** : la couverture se modifie à tout moment (y compris une fois accepté), sauf dossier refusé (`technician_profile_locked`, 409) ou organisation suspendue (`organization_suspended`, 403). Elle n'est pas exigée pour soumettre le dossier (F10).
- **Prêt à recevoir des demandes** (`readiness.receives_requests`) : dossier accepté et justificatifs exigés valables (R20), au moins une compétence, une zone, disponible.
- **Accès** : le technicien gère sa couverture ; l'administration la lit (`admin:technician.read`). Les restaurateurs n'y ont pas accès : la recherche (F14) passe par une fonction qui ne renvoie que des identifiants et une distance.
- **Établissements** : leur adresse est géocodée à la création et à chaque changement d'adresse, **sans bloquer la saisie** (adresse introuvable, hors de France ou service indisponible : position vide).

## Recherche des techniciens (préparée pour F14)
`TechnicianCoverageService.findCandidates({ location, departmentCode, equipmentTypeId | categoryId, at })`, fonction SQL `app.find_technician_candidates` : profil `ACCEPTED`, `is_available`, organisation active ; compétent (type exact, ou catégorie du type ou d'un de ses ancêtres) ; dans le rayon (`ST_DWithin`) **ou** dans un département couvert ; si `at` est donné, dans les horaires habituels et hors absence. Résultat trié par distance (km). F14 devra encore écarter les techniciens bloqués par un justificatif expiré (R20).

## Données concernées
Extension `postgis` ; colonnes `establishments.location`, `establishments.geocoded_at` ; tables `technician_skills`, `technician_service_areas`, `technician_availability`, `technician_calendar_blocks` (migration `f11_technician_coverage`) ; fonction `app.find_technician_candidates`. Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/me/technician-profile/coverage` | connecté | faite |
| PUT | `/v1/me/technician-profile/skills` | connecté | faite |
| PUT | `/v1/me/technician-profile/service-area` | connecté | faite |
| PUT | `/v1/me/technician-profile/availability` | connecté | faite |
| GET | `/v1/me/technician-profile/time-off` | connecté | faite |
| POST | `/v1/me/technician-profile/time-off` | connecté | faite |
| POST | `/v1/me/technician-profile/time-off/{id}/cancel` | connecté | faite |
| GET | `/v1/admin/technician-profiles/{id}/coverage` | admin:technician.read | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Compétences (arbre Chaud / Froid, types) | `/technicien/competences` (T03, `../web/pages-technicien.md`) | faits (chargement en squelette, vide, erreur, confirmation) ; hors ligne, gardé en file |
| Zone (adresse, rayon, départements ; carte à décider) | `/technicien/zone` (T04) | faits (chargement en squelette, vide, erreur, confirmation) ; sans carte, confirmé en ligne |
| Disponibilité, horaires, absences | `/technicien/disponibilites` (T05) | faits (chargement en squelette, vide, erreur, confirmation) ; horaires en file, absences en ligne |
| Couverture d'un technicien (lecture) | `/admin/techniciens/{id}` (A21, `../web/pages-admin.md`) | à faire |

## Critères d'acceptation
- [x] Compétences par catégorie ou par type, validées contre le catalogue, remplacement sans suppression.
- [x] Zone géocodée en métropole (rayon et départements), erreurs explicites (territoire, adresse introuvable, service indisponible).
- [x] Disponibilité, horaires habituels contrôlés, absences avec annulation.
- [x] Isolation : couverture invisible pour un autre compte (vérifiée en base avec le rôle de l'API) ; lecture par l'administration.
- [x] Recherche des techniciens compatibles (acceptation, compétence, zone, horaires, absences) testée.
- [x] Géocodage des établissements sans blocage de la saisie.
- [ ] Clé Google Maps posée par Terraform (dev, prod).
- [x] Écrans du technicien (profil, T03, T04, T05).
- [ ] Écran d'administration (A21).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F14 : appeler `findCandidates` avec la position de l'établissement (`establishments.location`, à lire par `$queryRaw`) et son département (`departmentFromPostalCode`) ; géocoder à la volée un établissement sans position ; écarter les profils bloqués (R20) ; temps de trajet réel à décider (ADR 0009).
- F18 / F21 : ajouter un `kind` (par exemple `INTERVENTION`) à `technician_calendar_blocks` pour réserver les créneaux ; durée et marge entre deux interventions : R09.
- Sociétés de réparation (F10, suite) : chaque technicien a sa propre couverture ; prévoir l'édition par la société (permission de supervision).
