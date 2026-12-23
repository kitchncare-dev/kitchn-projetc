# F10 : Inscription et validation des techniciens

- **Statut** : faite pour les **indépendants** (API ; écrans d'inscription, du dossier et de l'administration faits : `/inscription/technicien`, `/technicien/dossier`, `/admin/techniciens`, `/admin/justificatifs`). **Équipes** (société de réparation, service technique d'un CHR) faites le 2026-12-23 : inscription, comptes des techniciens, attribution et réaffectation (API et écrans `/technicien/equipe`, `/premier-mot-de-passe`). Missions internes d'un CHR : lot 2, à cadrer.
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-03)
- **Dépend de** : F04 (organisations), F05 (audit), F06 (back-office), F08 (stockage des fichiers, ADR 0008)
- **Utilisée par / prévue pour** : F11 (compétences, zones, disponibilité : faite, `F11-competences-zones-disponibilites.md`), F14 (seuls les techniciens acceptés reçoivent des demandes), F16 (interventions), F23 (avis)

## Objectif
Un technicien s'inscrit, complète son dossier professionnel (entreprise, SIRET, justificatifs) et le soumet ; l'administration l'instruit et l'accepte, le refuse ou demande un complément. Un technicien non validé ne reçoit pas de demandes réelles.

## Modèle (décision du propriétaire, 2026-12-03 ; R14)
- Un **technicien** est une personne (un compte) avec un **profil technicien**, rattachée à une **organisation technicienne** (`organizations.type = TECHNICIAN`).
- `organizations.technician_structure` :
  - `INDEPENDENT` (fait) : le technicien s'inscrit seul ; son organisation n'a qu'un membre, lui-même, propriétaire (`TECHNICIAN_OWNER`) ; **SIRET obligatoire**. Inviter un autre membre est refusé (`independent_technician_single_member`, 409).
  - `COMPANY` (fait, 2026-12-23) : une société de réparation s'inscrit, puis ajoute ses techniciens ; chacun a son compte et son profil dans l'organisation de la société, qui répond pour eux.
  - `CHR` (fait, 2026-12-23) : le service technique d'un hôtel, d'un restaurant ou d'un groupe ; même fonctionnement que `COMPANY` pour les missions de la place de marché. Ses missions internes (pour ses propres établissements) sont le **lot 2**, à cadrer (voir « Équipes »).
- Un compte a **au plus un** profil technicien.

## Équipes : société de réparation et CHR (R14, décisions du propriétaire du 2026-12-23)
- **Inscription** : technicien, puis « Vous êtes » : indépendant, société de réparation ou service technique d'un CHR (`structure` : `INDEPENDENT` par défaut, `COMPANY`, `CHR`). Le SIRET est unique **par type d'organisation** : un CHR peut avoir une organisation cliente et une organisation technicienne au même SIRET.
- **Un seul dossier, celui de l'organisation** : le profil du propriétaire porte les justificatifs et passe par l'administration. Les techniciens ajoutés (`team_member = true`) n'ont rien à déposer ; leur statut suit celui du dossier : validation, suspension, réintégration et refus s'appliquent à toute l'équipe, dans la même transaction. Une décision sur le profil d'un membre est refusée (`team_member_profile_managed`, 409), comme ses modifications de dossier. Les membres n'apparaissent pas dans la file de l'administration et ne reçoivent pas d'alerte d'expiration ; leur conformité (`can_operate`) est celle du dossier.
- **Comptes** : le propriétaire (permission `technician.manage`) crée le compte de chaque technicien (prénom, nom, e-mail, téléphone facultatif) ; adresse déjà utilisée : `email_taken` (409) ; dossier de l'organisation refusé ou suspendu : `technician_dossier_closed` (409). Le technicien ajouté reprend le statut du dossier avec sa décision (un complément demandé garde son motif). Un **mot de passe provisoire** (16 caractères lisibles en 4 groupes, environ 92 bits) est tiré par le serveur et renvoyé **une seule fois** : il n'est ni enregistré en clair, ni journalisé, ni rejoué (pas d'`Idempotency-Key` sur ces routes). Le propriétaire peut en tirer un autre tant que le technicien ne l'a pas changé (sinon `password_already_chosen`, 409) ; les sessions du technicien sont alors fermées. L'invitation classique est refusée aux organisations techniciennes (`technician_team_uses_accounts`, 409).
- **Première connexion** : tant que le mot de passe est provisoire (`provisional_account`), l'API refuse toute route sauf le profil, les organisations, les permissions, l'acceptation des documents légaux, la déconnexion et le changement de mot de passe (`password_change_required`, 403). Le front envoie vers `/premier-mot-de-passe`, puis vers les conditions d'utilisation.
- **Propositions** : chaque technicien reçoit les demandes selon son propre profil (compétences, zone, horaires, en ligne) et peut accepter. Le propriétaire voit les demandes de l'équipe, une ligne par demande avec ses destinataires, et **accepte pour un technicien** (il accepte la proposition de ce technicien : la mission lui est attribuée, le client est prévenu sous son nom, le technicien reçoit `assignment.assigned_by_team`). Un collègue ne voit ni n'accepte la proposition d'un autre.
- **Réaffectation** : avant le départ du technicien (ni départ, ni position envoyée, ni arrivée, ni diagnostic, ni devis), le propriétaire confie la mission à un collègue **qui a reçu la demande sans la décliner**, validé, en ligne et sans intervention planifiée qui la bloque. Prix, conversation et code d'arrivée ne changent pas ; le suivi du retard (R24) repart de zéro ; l'ancien technicien perd l'adresse ; le client et les deux techniciens sont prévenus (à chaque réaffectation) ; audité (`assignment.reassigned`). Un départ simultané l'emporte (`assignment_not_reassignable`, 409).
- **Missions** : un technicien ne voit que les siennes. Le propriétaire voit celles de l'équipe et peut écrire au client, mais ne fait pas les gestes du technicien (départ, arrivée, diagnostic, devis).
- **Retrait** : refusé tant que le technicien a une mission en cours (`technician_has_active_mission`, 409) ; sinon son appartenance et ses sessions sont fermées, il passe hors ligne et ne reçoit plus rien ; son historique reste.
- **Finances** : inchangées pour l'instant (chacun voit ses propres missions) ; qui voit quoi dans l'équipe reste à décider.
- **Lot 2, à cadrer** : missions internes d'un CHR pour ses propres établissements (lien avec l'organisation cliente, passage hors diffusion, prix et commission).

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
| Mon équipe : techniciens, ajout (mot de passe provisoire montré une fois), nouveau mot de passe provisoire, retrait | `/technicien/equipe` (propriétaire d'une société ou d'un CHR) | faite : squelette, liste réduite au propriétaire avec explication, erreurs de l'API sous les champs et les boutons, hors ligne signalé, confirmation visuelle avant retrait, identifiants affichés après création |
| Premier mot de passe d'un technicien ajouté | `/premier-mot-de-passe` | faite : erreurs par champ, hors ligne signalé, suite vers l'espace |
| Demandes de l'équipe (attribuer à un technicien) | bloc de `/technicien/propositions` | faite : vide expliqué, bloc indisponible avec « Réessayer », techniciens hors ligne non sélectionnables, confirmation avant attribution, erreur de l'API |
| Missions de l'équipe (réaffecter avant le départ) | bloc de `/technicien/affectations` | faite : vide expliqué, bloc indisponible avec « Réessayer », choix du collègue, confirmation, erreur de l'API |
| Instruction des dossiers (liste, dossier, décisions, justificatifs) | `/admin/techniciens`, `/admin/justificatifs` (A20 à A22, `../web/pages-admin.md`) | fait (squelettes, liste vide selon le filtre, erreurs de l'API sous les boutons, notification de succès puis relecture) |

## Critères d'acceptation
- [x] Inscription en indépendant : SIRET obligatoire et contrôlé, organisation d'un seul membre, dossier en brouillon.
- [x] Justificatifs typés et configurables, expiration contrôlée ; dossier complet exigé pour soumettre et accepter.
- [x] Instruction : vérification, complément motivé, refus motivé, acceptation, suspension, réintégration ; historique et audit.
- [x] Revue des justificatifs ; renouvellement après acceptation.
- [x] Isolation : dossier invisible pour un autre compte ; lecture transversale réservée à l'administration.
- [x] Sociétés de réparation (`COMPANY`) et services techniques de CHR (`CHR`) : comptes des techniciens, dossier commun, attribution et réaffectation.
- [ ] Missions internes d'un CHR (lot 2).
- [x] Expiration des justificatifs exigés (R20) : alerte à 3 semaines (indicateur), 7 jours de grâce, puis blocage jusqu'au dépôt d'un justificatif valable.
- [x] Envoi des alertes d'expiration, de fin de grâce et de blocage (notification + e-mail, tâche quotidienne du worker, F12).
- [x] Écran d'inscription d'un nouveau technicien (`/inscription/technicien`).
- [x] Écrans du dossier (T01, T02) et de l'administration (A20 à A22).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F11 : **faite** (`F11-competences-zones-disponibilites.md`) ; `is_available` se règle par `PUT /v1/me/technician-profile/availability`.
- F14 : ne proposer une demande qu'à un profil pouvant opérer (`findOperatingProfile`), disponible, compétent et dans la zone.
- F12 : fait (alertes J-21, expiration, blocage ; `DocumentAlertsService`, fonction `app.technician_document_deadlines()`).
- Sociétés et CHR : faits (`/v1/organizations/{id}/technicians`, `team-offers`, `team-assignments`, `/v1/assignments/{id}/reassign`). Justificatifs personnels (habilitations) d'un technicien d'équipe : non prévus, à décider si besoin.
- F17 (finances) : visibilité des recettes de l'équipe pour le propriétaire, à décider.
