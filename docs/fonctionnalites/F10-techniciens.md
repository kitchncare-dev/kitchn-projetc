# F10 : Inscription et validation des techniciens

- **Statut** : faite pour les **indépendants** (API ; écrans d'inscription, du dossier et de l'administration faits : `/inscription/technicien`, `/technicien/dossier`, `/admin/techniciens`, `/admin/justificatifs`). Sociétés de réparation et leurs techniciens : modèle prêt, à faire.
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-03)
- **Dépend de** : F04 (organisations), F05 (audit), F06 (back-office), F08 (stockage des fichiers, ADR 0008)
- **Utilisée par / prévue pour** : F11 (compétences, zones, disponibilité : faite, `F11-competences-zones-disponibilites.md`), F14 (seuls les techniciens acceptés reçoivent des demandes), F16 (interventions), F23 (avis)

## Objectif
Un technicien s'inscrit, complète son dossier professionnel (entreprise, SIRET, justificatifs) et le soumet ; l'administration l'instruit et l'accepte, le refuse ou demande un complément. Un technicien non validé ne reçoit pas de demandes réelles.

## Modèle (décision du propriétaire, 2026-12-03 ; R14)
- Un **technicien** est une personne (un compte) avec un **profil technicien**, rattachée à une **organisation technicienne** (`organizations.type = TECHNICIAN`).
- `organizations.technician_structure` :
  - `INDEPENDENT` (fait) : le technicien s'inscrit seul ; son organisation n'a qu'un membre, lui-même, propriétaire (`TECHNICIAN_OWNER`) ; **SIRET obligatoire**. Inviter un autre membre est refusé (`independent_technician_single_member`, 409).
  - `COMPANY` (à faire) : une société de réparation s'inscrit, puis ajoute ses techniciens ; chacun a son compte et son profil dans l'organisation de la société, qui les supervise. Le même modèle sert : plusieurs `technician_profiles` par organisation, justificatifs de la société (immatriculation, assurance) et justificatifs personnels (habilitations) à distinguer, permissions de supervision à ajouter (par exemple `technician.manage` pour le propriétaire).
- Un compte a **au plus un** profil technicien.

## Règles métier
- **Inscription** (`POST /v1/me/technician-profile`) : raison sociale, SIRET (14 chiffres, **clé de Luhn contrôlée**, cas de La Poste compris : `invalid_siret`, 422 ; déjà utilisé : `siret_taken`, 409), adresse, présentation et téléphone facultatifs. Crée en une fois l'organisation `TECHNICIAN` / `INDEPENDENT`, l'appartenance de propriétaire et le dossier en `DRAFT`. Un second dossier : `technician_profile_exists` (409). L'existence réelle de l'entreprise est vérifiée par l'administration sur le justificatif d'immatriculation (aucun service externe interrogé).
- **Identité légale** (raison sociale, SIRET, forme juridique) d'une organisation technicienne : modifiable seulement depuis le dossier, en brouillon ou complément demandé (`technician_identity_locked` sur `PATCH /v1/organizations/{id}`, 409).
- **Justificatifs** : types configurables par l'administration (`technician_document_types` : exigé ou non, expiration à saisir ou non, actif). Types de départ (décision du 2026-12-03) : **3 exigés** : justificatif d'immatriculation correspondant au SIRET (Kbis, avis INSEE…), pièce d'identité (avec expiration), assurance responsabilité civile professionnelle (avec expiration) ; facultatifs : attestation de capacité fluides frigorigènes et habilitation électrique (avec expiration), autre. Envoi multipart (type réel, 10 Mo, ADR 0008). Expiration obligatoire si le type l'exige (`expiry_date_required`) ; déjà expiré : `document_expired`. Statuts : `PENDING`, `ACCEPTED`, `REJECTED` (motif). Le technicien retire un justificatif déposé par erreur, jamais un justificatif accepté (`document_locked`).
- **Dossier complet** (`missing_requirements`) : SIRET valide, et pour chaque type exigé et actif, au moins un justificatif non refusé et non expiré. Exigé pour soumettre (`incomplete_profile`, 422 avec le détail), accepter et réintégrer (409).
- **Statuts** (spécification 2.8, plus `CHANGES_REQUESTED` pour le complément) :

| Action | De | Vers | Qui |
|---|---|---|---|
| `submit` | `DRAFT`, `CHANGES_REQUESTED` | `SUBMITTED` | technicien |
| `start-review` | `SUBMITTED` | `IN_REVIEW` | `admin:technician.verify` |
| `request-changes` (motif) | `IN_REVIEW` | `CHANGES_REQUESTED` | idem |
| `accept` (motif facultatif) | `IN_REVIEW` | `ACCEPTED` | idem ; justificatifs en attente acceptés |
| `refuse` (motif) | `IN_REVIEW` | `REFUSED` | idem ; définitif |
| `suspend` (motif) | `ACCEPTED` | `SUSPENDED` | idem |
| `reinstate` (motif) | `SUSPENDED` | `ACCEPTED` | idem |

  Autre transition : `invalid_transition` (409). Chaque changement est daté, signé, motivé quand il le faut, historisé (`technician_verifications`) et audité (`technician.*`). Le dossier se modifie en `DRAFT` / `CHANGES_REQUESTED` ; les justificatifs se déposent aussi une fois accepté ou suspendu (renouvellement), revus un par un (`technician_document.accepted` / `.rejected`).
- **Correspondance avec les états du dossier** : « en cours d'évaluation » = `start-review` ; « admis » = `accept` ; « pièce manquante ou incorrecte » = `request-changes` (motif ; le technicien complète et resoumet), éventuellement avec le refus d'un justificatif précis (`technician-documents/{id}/reject`, motif) ; « refus total » = `refuse` (motif, définitif).
- **Expiration des justificatifs exigés** (R20) : conformité calculée à chaque lecture, sans tâche planifiée (`compliance` dans le dossier, `compliance_status` dans la liste, `expires_soon` par justificatif) :
  - `EXPIRING_SOON` : expiration dans moins de 3 semaines (alerte envoyée par F12, comme l'expiration et le blocage) ;
  - `GRACE_PERIOD` : expiré depuis moins de 7 jours, compte encore actif ;
  - `BLOCKED` : au-delà, **suspension temporaire** : `can_operate` faux, aucune demande ni intervention (`TechniciansService.findOperatingProfile`, F14 / F16) ; le statut de validation reste `ACCEPTED` et le blocage se lève **dès le dépôt** d'un justificatif valable ;
  - `MISSING_DOCUMENTS` : un type exigé sans justificatif (par exemple ajouté après l'acceptation) : signalé, sans blocage automatique.
  Les justificatifs facultatifs ne comptent pas. Délais : `EXPIRY_WARNING_DAYS = 21`, `EXPIRY_GRACE_DAYS = 7` (`apps/api/src/modules/technicians/compliance.ts`).
- **Organisation suspendue** (F06) : le dossier n'est plus modifiable (`organization_suspended`, 403).
- **Accès** : le technicien voit son dossier (`/v1/me/technician-profile`) ; l'administration le lit avec `admin:technician.read` et décide avec `admin:technician.verify` (second facteur exigé). Politiques RLS dédiées : l'administration lit les dossiers, justificatifs, organisations techniciennes et fichiers de justificatifs, rien d'autre.
- **Pour F14 / F16** : `TechniciansService.findOperatingProfile(userId)` : seul un profil `ACCEPTED` et non bloqué (R20) reçoit des demandes et intervient.

## Données concernées
Colonne `organizations.technician_structure` ; tables `technician_profiles`, `technician_document_types`, `technician_documents`, `technician_verifications` (migration `f10_technicians`) ; permissions `admin:technician.read`, `admin:technician.verify`. Voir `../architecture/modele-donnees.md`.

## Routes API
| Méthode | Route | Accès | Statut |
|---|---|---|---|
| GET | `/v1/technician-document-types` | connecté | faite |
| POST | `/v1/me/technician-profile` | connecté | faite |
| GET | `/v1/me/technician-profile` | connecté | faite |
| PATCH | `/v1/me/technician-profile` | connecté | faite |
| POST | `/v1/me/technician-profile/documents` | connecté | faite |
| GET | `/v1/me/technician-profile/documents/{id}/download` | connecté | faite |
| POST | `/v1/me/technician-profile/documents/{id}/archive` | connecté | faite |
| POST | `/v1/me/technician-profile/submit` | connecté | faite |
| GET | `/v1/admin/technician-profiles` | admin:technician.read | faite |
| GET | `/v1/admin/technician-profiles/{id}` | admin:technician.read | faite |
| POST | `/v1/admin/technician-profiles/{id}/start-review`, `/request-changes`, `/accept`, `/refuse`, `/suspend`, `/reinstate` | admin:technician.verify | faite |
| GET | `/v1/admin/technician-documents/{id}/download` | admin:technician.read | faite |
| POST | `/v1/admin/technician-documents/{id}/accept`, `/reject` | admin:technician.verify | faite |
| GET | `/v1/admin/technician-document-types` | admin:technician.read | faite |
| POST / PATCH | `/v1/admin/technician-document-types[/{id}]` | admin:technician.verify | faite |

Idempotence : en-tête facultatif `Idempotency-Key` sur la dépôt d'un justificatif par le technicien ; même clé et même requête = réponse enregistrée rejouée, sans nouvel effet (`../architecture/api.md`).

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Inscription d'un nouveau technicien (compte, entreprise, justificatifs, envoi du dossier) | `/inscription/technicien` (P03, `../web/pages-communes.md`) | faite : chargement (squelette des documents légaux, boutons en attente), erreurs par champ et par pièce, reprise après échec partiel, succès « Votre dossier est envoyé » |
| Mon dossier : état, justificatifs (dépôt, retrait, renouvellement), envoi | `/technicien/dossier` (T02, `../web/pages-technicien.md`) | faite : squelette, erreur avec « Réessayer », pièces manquantes, succès (page relue après chaque action) ; modification des informations et téléchargement à faire |
| Devenir technicien depuis un compte existant | `/technicien/inscription` (T01) | à faire |
| Instruction des dossiers (liste, dossier, décisions, justificatifs) | `/admin/techniciens`, `/admin/justificatifs` (A20 à A22, `../web/pages-admin.md`) | fait (squelettes, liste vide selon le filtre, erreurs de l'API sous les boutons, notification de succès puis relecture) |

## Critères d'acceptation
- [x] Inscription en indépendant : SIRET obligatoire et contrôlé, organisation d'un seul membre, dossier en brouillon.
- [x] Justificatifs typés et configurables, expiration contrôlée ; dossier complet exigé pour soumettre et accepter.
- [x] Instruction : vérification, complément motivé, refus motivé, acceptation, suspension, réintégration ; historique et audit.
- [x] Revue des justificatifs ; renouvellement après acceptation.
- [x] Isolation : dossier invisible pour un autre compte ; lecture transversale réservée à l'administration.
- [ ] Sociétés de réparation (`COMPANY`) et supervision de leurs techniciens.
- [x] Expiration des justificatifs exigés (R20) : alerte à 3 semaines (indicateur), 7 jours de grâce, puis blocage jusqu'au dépôt d'un justificatif valable.
- [x] Envoi des alertes d'expiration, de fin de grâce et de blocage (notification + e-mail, tâche quotidienne du worker, F12).
- [x] Écran d'inscription d'un nouveau technicien (`/inscription/technicien`).
- [x] Écrans du dossier (T01, T02) et de l'administration (A20 à A22).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F11 : **faite** (`F11-competences-zones-disponibilites.md`) ; `is_available` se règle par `PUT /v1/me/technician-profile/availability`.
- F14 : ne proposer une demande qu'à un profil pouvant opérer (`findOperatingProfile`), disponible, compétent et dans la zone.
- F12 : fait (alertes J-21, expiration, blocage ; `DocumentAlertsService`, fonction `app.technician_document_deadlines()`).
- Sociétés : `POST /v1/organizations/{id}/technician-profiles` (ajout d'un technicien par la société), permissions de supervision, justificatifs de société ou personnels.
