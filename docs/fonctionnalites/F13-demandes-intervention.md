# F13 : Demande d'intervention et tarification du déplacement

- **Statut** : faite (API ; écrans du restaurateur et barème de l'administration faits). A : création d'une demande ; B : tarification du déplacement (R03 tranchée ; R01, R02 restent ouvertes pour F14, F15, F17).
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-04)
- **Dépend de** : F08 (équipements), F12 (notifications)
- **Utilisée par / prévue pour** : F13 B (tarif figé à l'envoi), F14 (diffusion aux techniciens, choix du technicien), F15 (devis), F16 (intervention), F18 (interventions planifiées), F27 (maintenance préventive)

## Objectif
Un membre d'une organisation cliente signale une panne ou demande une intervention sur **un équipement** d'un de ses établissements : il prépare un brouillon (description, urgence, photos), l'envoie, peut l'annuler tant qu'aucun technicien n'est engagé, et suit son historique.

## Décisions du propriétaire (2026-12-04)
- **Découpage** : A = création d'une demande (cette fiche, faite) ; B = tarification du déplacement (à venir).
- **Urgence (R04)** : `URGENT`, `NORMAL` ou `SCHEDULED` (planifiée à **une date et une heure précises**).
- **Équipement** : **exactement un** équipement référencé par demande.
- **Droits** : les trois rôles clients (`CUSTOMER_OWNER`, `CUSTOMER_MANAGER`, `CUSTOMER_EMPLOYEE`) créent, suivent et annulent les demandes des établissements auxquels ils ont accès.
- **Une seule demande en cours par équipement** (brouillon compris) : l'annulation et la clôture (F16) libèrent l'équipement.
- **Délais (R04)** : calculés selon l'heure et le nombre de techniciens disponibles en ligne (F14), pas de délai fixe par niveau.
- **Tarification (B, R03)** : frais de déplacement = **base x coefficient de zone x coefficient d'urgence**, arrondis à l'euro, bornés entre un minimum et un maximum ; barème **modifiable par l'administration**. Barème de départ : base 35 €, bornes **35 à 70 €** ; zones Paris (75) x1, petite couronne (92, 93, 94) x1,2, grande couronne (77, 78, 91, 95) x1,4 ; urgente x1,4, normale x1, planifiée x1 (de 35 € à Paris en normale à 69 € en grande couronne en urgence).
- **À l'envoi** : statut `SUBMITTED` (« envoyée »), demande figée, en attente de tarification (B) et de diffusion (F14). Annulation gratuite tant qu'aucun technicien n'est engagé ; R01 et R02 restent ouvertes pour B et F14.

## Règles métier
- **Création** (`POST /v1/establishments/{id}/service-requests`, `request.create`, établissement accessible) : brouillon (`DRAFT`) avec un équipement, une urgence et une description (1 à 4 000 caractères, espaces de début et de fin retirés).
  - Une demande non annulée existe déjà pour cet équipement : `equipment_has_open_request` (409), aussi en modifiant l'équipement d'un brouillon (index unique partiel en base).
  - L'équipement doit appartenir à l'organisation (sinon `equipment_not_found`, 404), être rangé dans **cet** établissement (`equipment_not_in_establishment`, 422) et ne pas être archivé (`equipment_archived`, 409). Établissement archivé : `establishment_archived` (409).
  - `SCHEDULED` exige `scheduled_for`, date **et heure** avec fuseau (`2027-01-15T09:30:00+01:00`), dans le futur : `scheduled_for_required`, `scheduled_for_in_past` (422) ; **au moins 24 h et au plus 30 jours à l'avance** (R04, 2026-12-10 : `scheduled_for_too_soon`, `scheduled_for_too_far`, 422, vérifié aussi à l'envoi et à la relance) ; une date seule est refusée (`validation_error`). `URGENT` et `NORMAL` n'en ont pas : `scheduled_for_not_allowed` (422).
- **Brouillon** : modifiable (`PATCH`, équipement du même établissement, urgence, date, description) ; repasser à `URGENT` ou `NORMAL` sans date efface la date planifiée. L'établissement ne change pas (nouvelle demande).
- **Pièces jointes** (brouillon seulement) : photos ou PDF (JPEG, PNG, WebP, HEIC, PDF ; type réel vérifié ; 10 Mo), **10 au plus** par demande (`attachment_limit_reached`, 409) ; lecture par lien temporaire de 5 minutes ; retrait logique (le fichier est conservé).
- **Envoi** (`submit`) : l'établissement, l'équipement et la date sont vérifiés à nouveau ; la demande passe à `SUBMITTED` et est **figée** :
  - `equipment_snapshot` : fiche de l'équipement à cet instant (type, marque, modèle, numéro de série, classe thermique, emplacement, caractéristiques…) ;
  - `establishment_snapshot` : nom, adresse, contact, consignes d'accès.
  Ensuite, plus de modification, de pièce jointe ni de nouvel envoi : `request_not_editable` (409). L'envoi lance la diffusion aux techniciens (F14, `F14-diffusion-matching.md`) ; sans aucun technicien compatible, la recherche suit quand même ses vagues (au moins 10 minutes chacune, d'autres techniciens pouvant passer en ligne) avant de passer à `NO_TECHNICIAN` (2026-12-10). Le créateur reçoit la notification `service_request.submitted` (avec e-mail).
- **Annulation** (`request.cancel`) : d'un brouillon, d'une demande envoyée ou restée sans technicien (`NO_TECHNICIAN`, F14) ; pas après l'affectation d'un technicien (`ASSIGNED`, puis `IN_PROGRESS` une fois son arrivée confirmée, F14 ; règles à définir avec R01 et R05), motif facultatif (1 000 caractères). Sinon `request_not_cancellable` (409). Si un autre membre annule, le créateur reçoit `service_request.cancelled` (avec e-mail).
- **Relance** (`POST /v1/service-requests/{id}/relaunch`, `request.create`, 2026-12-10) : d'une demande `NO_TECHNICIAN` seulement (sinon `request_not_relaunchable`, 409). Les frais sont **recalculés au barème du moment** (`travel_fee_cents`, `pricing_snapshot`), la hausse proposée est remise à zéro, la demande repasse à `SUBMITTED` (historique) et une nouvelle recherche démarre depuis la zone A (nouvelle génération, F14). Idempotente (`Idempotency-Key`).
- **Suppression** (`DELETE /v1/service-requests/{id}`, `request.cancel`, 204, 2026-12-10) : d'un brouillon ou d'une demande `NO_TECHNICIAN` (sinon `request_not_deletable`, 409). Suppression **logique** : `deleted_at`, `deleted_by`, statut `CANCELLED` (motif « Demande supprimée », historique). La demande disparaît de la liste, son détail répond 404 et l'équipement est libéré pour une nouvelle demande. Personne n'est prévenu.
- **Frais de déplacement (B)** :
  - Zone tirée du code postal de l'établissement ; hors de ces départements (ou hors de France) : `zone_not_served` (422), dès la création du brouillon, à l'estimation et à l'envoi.
  - Estimation avant création : `GET /v1/establishments/{id}/travel-fee-estimate?urgency=…` (même calcul).
  - À l'envoi, les frais sont **figés** au barème en vigueur : `travel_fee_cents`, `currency` et `pricing_snapshot` (version du barème, zone, coefficients, bornes) ; une modification ultérieure du barème ne les change pas. La notification d'envoi indique le montant.
  - Barème (`GET` / `PUT /v1/admin/travel-fees`, `admin:pricing.manage`) : base, minimum, maximum en centimes (1 à 100 000, minimum ≤ maximum, sinon `invalid_fee_bounds`), coefficients en % (50 à 300). Chaque modification crée une **nouvelle version** (les anciennes sont conservées) et est auditée (`travel_fee_settings.updated`). Les départements des zones sont fixés dans le code (`pricing/travel-fee.ts`).
  - Qui paie et quand (déplacement dû si le devis est refusé, R01 ; aucun technicien, R02 ; paiement, R05) : F14, F15, F17.
- **Historique des statuts** : chaque transition (création, envoi, annulation) est notée avec son auteur et son motif ; ajout seul.
- **Lecture** : liste (`request.read`) limitée aux établissements accessibles (`establishment.access_all` ou établissements attribués), filtres `status`, `urgency`, `establishment_id`, `equipment_id`, `created_from` (inclus), `created_to` (exclu), plus récentes d'abord ; demandes supprimées exclues ; détail avec `allowed_actions` (`update`, `add_attachment`, `submit`, `cancel`, `relaunch` pour `NO_TECHNICIAN` avec `request.create`, `delete` pour `DRAFT` et `NO_TECHNICIAN` avec `request.cancel`), vide dans une organisation suspendue.
- **Isolation** : une demande d'une autre organisation ou d'un établissement non accessible est introuvable (`service_request_not_found`, 404), dans l'API et en base (RLS).

## Données concernées
Tables `service_requests`, `service_request_attachments`, `service_request_status_history` (migration `f13_service_requests`), `travel_fee_settings` et colonnes de frais de `service_requests` (migration `f13b_travel_fees`) ; lecture de `establishments`, `equipment`, `files`. Voir `../architecture/modele-donnees.md`.

- **Vidéos (2026-12-21, ADR 0026, acceptée le 2026-12-22)** : 45 secondes au plus (au-delà, coupée avant l'envoi et annoncée ; à défaut, par la conversion), 500 Mo, **3 par demande** (`409 too_many_videos`) et dans les 10 pièces jointes ; brouillon seulement. Envoi en deux temps : `POST …/videos` ouvre une session de dépôt direct au stockage (Cloud Run limite une requête à 32 Mio), le navigateur y dépose la vidéo, puis `POST …/videos/{fileId}/complete` crée la pièce jointe (`status: PENDING`). Le job `my-api-video` la convertit (MP4 H.264, meilleure qualité possible, 1080p au plus, HDR ramené en SDR, sans métadonnées) et produit une image d'aperçu ; la pièce jointe passe à `READY` (`duration_ms`, `has_poster`) ou `FAILED` (source illisible, ou 3 essais). Sans bucket ni job configurés, `video_unavailable` (503) et l'écran cache le bouton (`GET /v1/me/media-capabilities`).
- **Rétention (2026-12-21, ADR 0025)** : les pièces jointes sont effacées du stockage 7 jours après la clôture ou l'annulation de la demande (ou 7 jours après leur envoi s'il est plus tardif) ; la fiche reste, le téléchargement répond 410 `media_expired` et l'API renvoie `expired: true`. Tâche `media-retention` du worker, chaque nuit.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| POST | `/v1/establishments/{id}/service-requests` | `request.create` | faite |
| GET | `/v1/organizations/{id}/service-requests` | `request.read` | faite |
| GET | `/v1/service-requests/{id}` | `request.read` | faite |
| PATCH | `/v1/service-requests/{id}` | `request.create` | faite |
| POST | `/v1/service-requests/{id}/attachments` | `request.create` | faite |
| GET | `/v1/service-requests/{id}/attachments/{attachmentId}/download` | `request.read` | faite |
| POST | `/v1/service-requests/{id}/attachments/{attachmentId}/remove` | `request.create` | faite |
| POST | `/v1/service-requests/{id}/submit` | `request.create` | faite |
| POST | `/v1/service-requests/{id}/cancel` | `request.cancel` | faite |
| POST | `/v1/service-requests/{id}/relaunch` | `request.create` | faite (2026-12-10) |
| DELETE | `/v1/service-requests/{id}` | `request.cancel` | faite (2026-12-10) |
| GET | `/v1/service-requests/{id}/status-history` | `request.read` | faite |
| GET | `/v1/establishments/{id}/travel-fee-estimate` | `request.create` | faite |
| GET | `/v1/admin/travel-fees` | `admin:pricing.manage` | faite |
| PUT | `/v1/admin/travel-fees` | `admin:pricing.manage` | faite |

Idempotence : en-tête facultatif `Idempotency-Key` sur la création du brouillon, ajout d'une pièce jointe (l'empreinte couvre le fichier) envoi et relance de la demande ; même clé et même requête = réponse enregistrée rejouée, sans nouvel effet (`../architecture/api.md`).

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Nouvelle demande (établissement, équipement, urgence, date, description, photos) | `/demandes/nouvelle` (R02, `../web/pages-restaurateur.md`) | faite |
| Barème des frais de déplacement (back-office) | `/admin/tarifs` (A40, `../web/pages-admin.md`) | faite (2026-12-08) |
| Liste des demandes (filtres ; brouillons en lignes compactes, supprimables sur place) | `/demandes` (R01) | faite ; suppression des brouillons le 2026-12-10 |
| Détail d'une demande (historique, annulation, relance et suppression) | `/demandes/{id}` (R03 ; lien des notifications) | faite (2026-12-07) ; relance et suppression le 2026-12-10 |

## Critères d'acceptation
- [x] Brouillon sur un équipement de l'établissement ; équipement d'un autre établissement, archivé ou d'une autre organisation refusé.
- [x] Urgence `URGENT` / `NORMAL` / `SCHEDULED` ; date et heure futures exigées pour une demande planifiée (API et contrainte `CHECK`).
- [x] Photos et documents sur un brouillon (type réel, taille, nombre), lien temporaire, retrait.
- [x] Vidéos sur un brouillon (2026-12-21) : préparation, dépôt, fin d'envoi, conversion réelle par ffmpeg (portrait, sans son, plus de 45 s, HDR, liste de lecture déguisée refusée), reprise après une erreur passagère, 3 essais au plus, 3 vidéos au plus, cloisonnement.
- [x] Envoi : demande figée avec copies de l'équipement et de l'établissement ; une modification ultérieure de la fiche ne change pas la copie.
- [x] Annulation d'un brouillon ou d'une demande envoyée, historique des statuts, notifications.
- [x] Membre limité à un établissement ; isolation des organisations vérifiée par l'API et en base avec le rôle de l'API.
- [x] F13 B : frais estimés, figés à l'envoi, barème versionné et audité, zone non desservie refusée.
- [x] Relance d'une demande sans technicien (frais recalculés) ; suppression d'un brouillon ou d'une demande sans technicien (e2e `dispatch.e2e-spec.ts`).
- [x] Écrans.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- **F14 à F17** (R01, R05 tranchées le 2026-12-04) : les frais figés (`travel_fee_cents`) deviennent dus quand le technicien valide son arrivée géolocalisée, quel que soit le devis ; intégrés au total si le devis est accepté, payés seuls s'il est refusé. Aucun frais avant l'arrivée (proposition R02).
- **F14** : les délais (R04) seront calculés selon l'heure et le nombre de techniciens disponibles en ligne. Le technicien pourra voir les frais figés (`travel_fee_cents`) avant d'accepter.
- **F14** (faite en partie, `F14-diffusion-matching.md`) : nouveaux statuts après `SUBMITTED` (`ALTER TYPE service_request_status ADD VALUE`) ; les contraintes `CHECK` couvrent déjà tout statut autre que `DRAFT` et `CANCELLED` (`submitted_at` obligatoire). L'annulation n'est permise aujourd'hui que depuis `DRAFT` et `SUBMITTED` (`CANCELLABLE`) : les conditions après engagement d'un technicien dépendent de R01 et R02. Ajouter une politique RLS de lecture pour le technicien affecté (et l'administration) ; la recherche des candidats utilise `app.find_technician_candidates` (F11) avec la position de l'établissement et le type de l'équipement de la copie.
- **F16** : ajouter les statuts de clôture à l'exclusion de l'index `service_requests_one_open_per_equipment` (recréer l'index).
- **F18** : une demande `SCHEDULED` porte déjà sa date et son heure (`scheduled_for`) ; délai minimal, horizon maximal et conflits de planning restent à décider (R08, R09).
- **F09 / F16** : l'intervention pourra rattacher ses entrées d'historique technique à `service_request_id`.
- **Notifications** : liens `/demandes/{id}` à faire correspondre à la route du front quand l'écran existera.
