# F10 : Inscription et validation des techniciens

- **Statut** : faite pour les **indépendants** (API ; écrans à faire). Sociétés de réparation et leurs techniciens : modèle prêt, à faire.
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-03)
- **Dépend de** : F04 (organisations), F05 (audit), F06 (back-office), F08 (stockage des fichiers, ADR 0008)
- **Utilisée par / prévue pour** : F11 (compétences, zones, disponibilité), F14 (seuls les techniciens acceptés reçoivent des demandes), F16 (interventions), F23 (avis)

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
- **Justificatifs** : types configurables par l'administration (`technician_document_types` : exigé ou non, expiration à saisir ou non, actif). Types de départ : immatriculation (Kbis, avis INSEE… exigé), assurance responsabilité civile professionnelle (exigée, avec expiration), attestation de capacité fluides frigorigènes et habilitation électrique (facultatives, avec expiration), autre. Envoi multipart (type réel, 10 Mo, ADR 0008). Expiration obligatoire si le type l'exige (`expiry_date_required`) ; déjà expiré : `document_expired`. Statuts : `PENDING`, `ACCEPTED`, `REJECTED` (motif). Le technicien retire un justificatif déposé par erreur, jamais un justificatif accepté (`document_locked`).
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
- **Organisation suspendue** (F06) : le dossier n'est plus modifiable (`organization_suspended`, 403).
- **Accès** : le technicien voit son dossier (`/v1/me/technician-profile`) ; l'administration le lit avec `admin:technician.read` et décide avec `admin:technician.verify` (second facteur exigé). Politiques RLS dédiées : l'administration lit les dossiers, justificatifs, organisations techniciennes et fichiers de justificatifs, rien d'autre.
- **Pour F14** : `TechniciansService.findAcceptedProfile(userId)` : seul un profil `ACCEPTED` pourra recevoir des demandes.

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

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Inscription technicien, dossier, justificatifs, soumission | espace `(technicien)`, à définir | à faire |
| Instruction des dossiers (liste, dossier, décisions, justificatifs) | espace `(admin)`, à définir | à faire |

## Critères d'acceptation
- [x] Inscription en indépendant : SIRET obligatoire et contrôlé, organisation d'un seul membre, dossier en brouillon.
- [x] Justificatifs typés et configurables, expiration contrôlée ; dossier complet exigé pour soumettre et accepter.
- [x] Instruction : vérification, complément motivé, refus motivé, acceptation, suspension, réintégration ; historique et audit.
- [x] Revue des justificatifs ; renouvellement après acceptation.
- [x] Isolation : dossier invisible pour un autre compte ; lecture transversale réservée à l'administration.
- [ ] Sociétés de réparation (`COMPANY`) et supervision de leurs techniciens.
- [ ] Expiration des justificatifs : alerte et effet automatique (suspension ?) par une tâche planifiée (à décider, voir R20).
- [ ] Écrans.

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F11 : compétences (Chaud / Froid, catégories), zones, disponibilité (`technician_profiles.is_available` existe déjà, sans effet tant que le profil n'est pas accepté).
- F14 : ne proposer une demande qu'à un profil `ACCEPTED`, disponible, compétent et dans la zone.
- Sociétés : `POST /v1/organizations/{id}/technician-profiles` (ajout d'un technicien par la société), permissions de supervision, justificatifs de société ou personnels.
