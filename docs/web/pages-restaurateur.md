# Espace restaurateur

Organisation active de type `CUSTOMER` (`espaces.md`). Adresses sans préfixe. `{org}` désigne l'organisation active.
Pages **faites** : R00 (accueil), R01 (liste des demandes) et R02 (nouvelle demande), avec la navigation de l'espace et le bandeau « Adresse e-mail non vérifiée » (2026-12-05). R10 `/equipements`, P12 `/compte` et P13 `/notifications` affichent pour l'instant « Cette page arrive bientôt » (`components/customer/coming-soon.tsx`) : les liens existent déjà dans la navigation. Les autres sont **à faire** ; l'API de chaque page est **faite** sauf mention contraire.
Rappel : sans `establishment.access_all`, un membre ne voit que les établissements qui lui sont attribués (l'API filtre déjà).

## Navigation de l'espace (faite)
- **En haut** : à gauche, le profil (initiales, organisation, nom ; menu avec l'adresse e-mail, « Mon compte » et « Se déconnecter », fermé par Échap ou clic en dehors) ; à droite, la cloche vers `/notifications` avec le nombre de non-lues (`GET /v1/me/notifications/unread-count`, absent si l'API ne répond pas).
- **En bas sur téléphone** (dans l'en-tête à partir de `md`) : Accueil, Demandes, Équipements ; la rubrique ouverte est marquée (`aria-current`).
- Code : `app/(restaurateur)/layout.tsx`, `components/customer/`.

## Accueil

### R00 `/accueil` : accueil de l'espace
- **Statut** : faite (`apps/web/app/(restaurateur)/accueil/`). `/` et la connexion y mènent un restaurateur.
- **Affiche** : date du jour, « Bonjour, {prénom} », « Un équipement en panne ? » et le bouton « Demander une intervention » (permission `request.create` ; sinon une phrase explique qu'il faut demander ce droit).
- **Non fait** : carte « devis à valider » : aucune route de l'API ne liste les devis en attente d'une organisation (à prévoir côté API, par exemple `GET /v1/organizations/{org}/quotes?awaiting_decision=true`).

## Demandes d'intervention

### R01 `/demandes` : liste des demandes (F13)
- **Statut** : faite (`apps/web/app/(restaurateur)/demandes/`), en lecture seule. Filtre par statut (`?statut=`), 20 demandes par page (`?page=`), du plus récent au plus ancien ; mention « Décision attendue » quand `allowed_actions` contient `accept_price_increase`. États : squelette, liste vide (avec ou sans filtre), rôle sans `request.read`, erreur « Page indisponible » (`app/error.tsx`).
- Bouton « Nouvelle demande » (permission `request.create`) ; après un envoi, `?envoyee=1` affiche « Demande envoyée ».
- **Hors ligne** (ADR 0013) : premier affichage rendu par le serveur, puis liste dans le cache client (`GET /bff/demandes`, clé `service-requests`) : lisible hors ligne, même après rechargement (service worker), avec « Hors ligne : liste du … ». Les brouillons gardés sur l'appareil apparaissent en tête, « En attente d'envoi ». Un brouillon envoyable (`submit` dans `allowed_actions`) est un lien « Reprendre le brouillon » vers `/demandes/nouvelle?brouillon={id}`.
- **Non fait** : le clic sur une ligne envoyée (R03), masqué tant que la page n'existe pas ; filtres urgence, établissement, équipement et date.
- **Données** : `GET /v1/organizations/{org}/service-requests` (filtres : statut, urgence, établissement, équipement, date de création ; paginé).
- **Affiche** : équipement, établissement, urgence, statut (brouillon, envoyée, technicien trouvé, en cours, sans technicien, annulée), date ; pastille quand une décision est attendue (relance plus chère proposée, devis à choisir).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Nouvelle demande | permission `request.create` | lien | `/demandes/nouvelle` |
| (clic sur une ligne) | toujours | lien | `/demandes/{id}` |

### R02 `/demandes/nouvelle` : nouvelle demande (F13 A et B)
- **Statut** : faite (`apps/web/app/(restaurateur)/demandes/nouvelle/`, actions `lib/customer/new-request-actions.ts`). Formulaire court, une seule page, le plus de choix possible préremplis :
  - **établissement** : masqué s'il n'y en a qu'un ; sinon celui de `?equipement=`, ou le premier ;
  - **équipement** : celui de `?equipement=`, ou le seul de l'établissement ; « Un autre équipement » ouvre l'**ajout express** (nom, avec suggestions du catalogue, et Chaud / Froid). L'ajout express crée la fiche (`POST /v1/libraries/{id}/equipment`) dans la première bibliothèque de l'établissement, ou dans une bibliothèque « Cuisine » créée si besoin (`POST /v1/establishments/{id}/libraries`). Un type du catalogue qui exige des caractéristiques est enregistré comme type saisi. Il faut `equipment.manage` (et `library.manage` s'il n'y a aucune bibliothèque) ; sans ce droit et sans équipement, un message renvoie vers un responsable ;
  - **panne** : boutons de pannes fréquentes (selon Chaud / Froid) qui complètent la description ;
  - **urgence** : « Normale » cochée par défaut (choix du propriétaire, 2026-12-06) ; « Planifiée » propose le lendemain 9 h (heure de Paris) ; les frais de déplacement de l'établissement et de l'urgence sont affichés et relus à chaque changement ;
  - **photos** facultatives (10 au plus, 10 Mo chacune).
- **Envoi** : brouillon (`POST`, ou `PATCH` s'il existe déjà après un échec), photos une par une (limite de taille des actions serveur), puis **délai d'annulation de 10 s** (« Envoi aux techniciens dans 10 s » : « Annuler l'envoi » ou « Envoyer maintenant » ; saisie figée pendant le délai), puis `submit`. Annuler ne supprime rien : la demande reste en brouillon, modifiable, à renvoyer ou à reprendre plus tard depuis R01 ; quitter la page pendant le délai n'envoie rien. Après un échec, un nouvel essai ne recrée ni l'équipement, ni le brouillon, ni les photos déjà envoyées. Messages d'erreur de l'API affichés tels quels (par exemple « Une demande est déjà en cours pour cet équipement »). Succès : `/demandes?envoyee=1`, formulaire remis à zéro.
- **Clés d'idempotence** : chaque création (bibliothèque, équipement, brouillon, chaque photo, envoi) porte une clé `Idempotency-Key` stable d'un essai à l'autre.
- **Hors ligne** (ADR 0013) : le bouton devient « Garder le brouillon » (action en file) ; « Envoyer la demande » exige une connexion. Le brouillon et ses photos sont gardés sur l'appareil (IndexedDB), enregistrés au retour du réseau (équipement express, brouillon, photos ; jamais l'envoi), puis « Brouillon enregistré ». Toast « Annuler » (10 s) tant que l'enregistrement n'a pas commencé, puis « Rétablir ».
- **Reprise d'un brouillon** : `?brouillon={id}` (`GET /v1/service-requests/{id}`) préremplit établissement, équipement, urgence, date et description ; l'enregistrement fait un `PATCH`, les photos déjà jointes comptent dans la limite de 10.
- **Non fait** : retrait d'une photo déjà envoyée ; affichage des photos déjà jointes d'un brouillon repris.
Accessible aussi depuis la fiche d'un équipement (`?equipement={id}` préremplit l'équipement et l'établissement).
- **Données** : `GET /v1/organizations/{org}/establishments`, `GET /v1/organizations/{org}/equipment` (filtré par établissement), `GET /v1/establishments/{id}/travel-fee-estimate?urgency=` (frais de déplacement affichés avant l'envoi).
- **Champs** : établissement, équipement, urgence (urgente, normale, planifiée), date et heure (planifiée seulement), description, photos.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer le brouillon | toujours | `POST /v1/establishments/{id}/service-requests` | `/demandes/{id}` (brouillon) |
| Ajouter une photo | brouillon créé | `POST /v1/service-requests/{id}/attachments` | vignette ajoutée |
| Retirer (par photo) | brouillon | `POST /v1/service-requests/{id}/attachments/{attachmentId}/remove` | vignette retirée |
| Envoyer la demande | champs complets | brouillon enregistré si besoin, puis `POST /v1/service-requests/{id}/submit` | `/demandes/{id}` : recherche d'un technicien en cours |

Erreurs à prévoir : une demande déjà en cours pour cet équipement, date planifiée dans le passé, établissement sans adresse localisée.

### R03 `/demandes/{id}` : suivi d'une demande (F13, F14, F15) — lien des notifications
Page centrale du restaurateur : elle suit la demande de l'envoi jusqu'au choix du devis. Les blocs s'affichent selon l'avancement.
- **Données** : `GET /v1/service-requests/{id}` (avec `allowed_actions`, `dispatch`, `price_increase`, `assignment`), `GET /v1/service-requests/{id}/status-history`, `GET /v1/service-requests/{id}/diagnosis` (404 tant qu'il n'existe pas), `GET /v1/service-requests/{id}/quote` (idem, avec ses propres `allowed_actions`).
- **Blocs** :
  1. **Résumé** : équipement, établissement, urgence, description, photos (téléchargement par `GET /v1/service-requests/{id}/attachments/{attachmentId}/download`), frais de déplacement.
  2. **Recherche d'un technicien** (`SUBMITTED`) : vague en cours et heure de fin ; jamais la liste des techniciens sollicités.
  3. **Relance plus chère** (urgence sans réponse, `price_increase.status = PROPOSED`) : nouveaux frais proposés.
  4. **Technicien** (`ASSIGNED`, `IN_PROGRESS`) : prénom et initiale, « en route », « arrivé » (`assignment.travel_started_at`, `assignment.arrived_at`).
  5. **Diagnostic** : cause identifiée ou non, constat.
  6. **Devis** : lignes, totaux HT, TVA, TTC, frais de déplacement, total si réparation immédiate, créneaux proposés, **compte à rebours** jusqu'à `decision_deadline` (puis `scheduling_deadline`), historique du devis.
  7. **Historique** de la demande.

| Bouton | Affiché si (`allowed_actions`) | Action | Ensuite |
|---|---|---|---|
| Modifier | `update` (brouillon) | formulaire de R02 ; `PATCH /v1/service-requests/{id}` | page rechargée |
| Ajouter une photo | `add_attachment` | `POST /v1/service-requests/{id}/attachments` | vignette ajoutée |
| Envoyer la demande | `submit` | `POST /v1/service-requests/{id}/submit` | bloc « recherche » |
| Annuler la demande | `cancel` | confirmation avec motif facultatif ; `POST /v1/service-requests/{id}/cancel` | statut « annulée » |
| Accepter la hausse | `accept_price_increase` | `POST /v1/service-requests/{id}/price-increase/accept` | nouveaux frais, recherche relancée |
| Garder le prix actuel | `decline_price_increase` | `POST /v1/service-requests/{id}/price-increase/decline` | la recherche continue |
| Réparer maintenant | devis : `accept` | confirmation montrant le total avec déplacement ; `POST /v1/quotes/{id}/accept` | devis accepté, le technicien poursuit |
| Planifier la réparation | devis : `schedule` | confirmation (déplacement facturé à part) ; `POST /v1/quotes/{id}/schedule` | choix d'un créneau dans les 48 h |
| Choisir ce créneau (par créneau) | devis : `choose_slot` | `POST /v1/quotes/{id}/choose-slot` (`slot_id`) | devis planifié, créneau affiché |
| Refuser le devis | devis : `refuse` | confirmation avec motif facultatif ; `POST /v1/quotes/{id}/refuse` | devis refusé ; déplacement dû |
| Rouvrir le devis | devis : `reopen` | `POST /v1/quotes/{id}/reopen` | attente d'une nouvelle version du technicien |

Le compte à rebours arrivé à zéro recharge la page : l'API applique le délai à la lecture (« à planifier », puis « expiré »).
Prévu : messagerie avec le technicien (F22), suivi de l'intervention et validation (F16), paiement (F17), avis (F23).

## Équipements

### R10 `/equipements` : parc d'équipements (F08)
- **Données** : `GET /v1/organizations/{org}/equipment` (recherche `q`, filtres : établissement, bibliothèque, catégorie, type, marque, classe chaud / froid, garantie, archivés), `GET /v1/organizations/{org}/libraries`.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Ajouter un équipement | permission `equipment.manage` | lien | `/equipements/nouveau` |
| (clic sur une ligne) | toujours | lien | `/equipements/{id}` |

### R11 `/equipements/nouveau` : ajout (F07, F08)
- **Données** : bibliothèques (`GET /v1/establishments/{id}/libraries`), catalogue (`GET /v1/catalog/categories`, `GET /v1/catalog/equipment-types`, `GET /v1/catalog/equipment-types/{id}` pour les caractéristiques, `GET /v1/catalog/brands` pour les suggestions de marque).
- **Champs** : bibliothèque, type (ou « Autre »), marque, modèle, numéro de série, caractéristiques du type, quantité.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Ajouter | quantité 1 | `POST /v1/libraries/{id}/equipment` | `/equipements/{id}` |
| Ajouter (n équipements) | quantité > 1 | `POST /v1/libraries/{id}/equipment/batch` | `/equipements` filtré sur la bibliothèque |

### R12 `/equipements/{id}` : fiche d'un équipement (F08, F09)
- **Données** : `GET /v1/equipment/{id}` (avec `allowed_actions`), `GET /v1/equipment/{id}/documents`, `GET /v1/equipment/{id}/history` (avec `allowed_actions` par entrée), `GET /v1/equipment/{id}/events`.
- **Onglets** : informations, photos et documents, historique technique, journal (déplacements, archivage).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Demander une intervention | permission `request.create`, équipement non archivé | lien | `/demandes/nouvelle?equipement={id}` |
| Modifier | `update` | `PATCH /v1/equipment/{id}` | confirmation |
| Déplacer | `move` | choix de la bibliothèque ; `POST /v1/equipment/{id}/move` | confirmation |
| Archiver | `archive` | confirmation ; `POST /v1/equipment/{id}/archive` | fiche archivée |
| Restaurer | `restore` | `POST /v1/equipment/{id}/restore` | fiche active |
| Ajouter un document | `add_document` | `POST /v1/equipment/{id}/documents` | document listé |
| Télécharger (par document) | toujours | `GET /v1/equipment-documents/{id}/download` | fichier |
| Retirer (par document) | `equipment.manage` | `POST /v1/equipment-documents/{id}/archive` | document retiré |
| Déclarer une panne ou une réparation | `equipment.manage` | `POST /v1/equipment/{id}/history` | entrée ajoutée à la frise |
| Retirer (par entrée d'historique) | entrée : `withdraw` | `POST /v1/equipment/{id}/history/{entryId}/withdraw` | entrée barrée |

Prévu : QR code et export (F20), plans d'entretien (F27), lecture assistée des factures (F28).

## Établissements

### R20 `/etablissements` : liste (F04)
- **Données** : `GET /v1/organizations/{org}/establishments` (`include_archived`).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Ajouter un établissement | permission `establishment.create` | lien | `/etablissements/nouveau` |

### R21 `/etablissements/nouveau` et `/etablissements/{id}` : création et fiche (F04, F08)
- **Données** : `GET /v1/establishments/{id}`, `GET /v1/establishments/{id}/libraries`, `GET /v1/organizations/{org}/members` (pour les accès).
- **Champs** : nom, adresse, contact sur place, téléphone, consignes d'accès (montrées au technicien après acceptation).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Créer | création, permission `establishment.create` | `POST /v1/organizations/{org}/establishments` | fiche de l'établissement |
| Enregistrer | permission `establishment.update` | `PATCH /v1/establishments/{id}` | confirmation (l'adresse est relocalisée) |
| Archiver | permission `establishment.update` | confirmation ; `POST /v1/establishments/{id}/archive` | liste |
| Ajouter une bibliothèque | permission `library.manage` | `POST /v1/establishments/{id}/libraries` | bibliothèque listée |
| Renommer (par bibliothèque) | permission `library.manage` | `PATCH /v1/libraries/{id}` | confirmation |
| Gérer les accès | permission `organization.manage_members` | choix des membres ; `PUT /v1/establishments/{id}/members` | confirmation |

## Organisation

### R30 `/organisation` : informations et membres (F04, F08)
- **Données** : `GET /v1/organizations/{org}`, `GET /v1/organizations/{org}/members`, `GET /v1/organizations/{org}/invitations`, `GET /v1/organizations/{org}/members/{userId}/permissions`.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer (informations) | permission `organization.update` | `PATCH /v1/organizations/{org}` | confirmation |
| Inviter un membre | permission `organization.manage_members` | adresse e-mail et rôle ; `POST /v1/organizations/{org}/invitations` | invitation listée |
| Changer le rôle (par membre) | `organization.manage_members` | `PATCH /v1/organizations/{org}/members/{userId}` | confirmation |
| Retirer (par membre) | `organization.manage_members`, pas soi-même | confirmation ; `POST /v1/organizations/{org}/members/{userId}/revoke` | membre retiré |
| Droits délégués (par membre) | `organization.manage_members` | cases des permissions délégables ; `PUT /v1/organizations/{org}/members/{userId}/permissions` | confirmation |
