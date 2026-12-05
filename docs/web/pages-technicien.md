# Espace technicien

Organisation active de type `TECHNICIAN` (`espaces.md`). Adresses sous `/technicien`.
Pages **faites** : T02 (dossier), avec l'en-tête de l'espace (« Se déconnecter ») et le bandeau « Adresse e-mail non vérifiée » (2026-12-05). Les autres sont **à faire** ; l'API de chaque page est **faite** sauf mention contraire.
Tant que le dossier n'est pas **accepté**, seules les pages T01 à T05 sont ouvertes ; un bandeau rappelle l'état du dossier et ce qu'il reste à faire (`missing_requirements`).

## Inscription et dossier

### T01 `/technicien/inscription` : devenir technicien (F10)
Pour un compte **existant** sans profil technicien (lien depuis `/bienvenue`). Un nouveau visiteur passe par `/inscription/technicien` (P03, **faite**), qui crée le compte, le profil et dépose les premiers justificatifs.
- **Champs** : raison sociale, SIRET (14 chiffres), adresse, téléphone et présentation facultatifs.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Créer mon profil | toujours | `POST /v1/me/technician-profile` (crée l'organisation technicienne indépendante et le dossier en brouillon) | l'organisation devient active ; `/technicien/dossier` |

Erreurs à prévoir : SIRET invalide (`invalid_siret`), SIRET déjà inscrit (`siret_taken`), profil déjà existant.

### T02 `/technicien/dossier` : mon dossier (F10)
- **Statut** : faite (`apps/web/app/technicien/dossier/`), **accueil de l'espace** tant que les propositions (T10) n'existent pas (`/technicien` y redirige). Le premier dépôt peut aussi se faire à la fin de `/inscription/technicien` (P03), dont l'écran final mène ici (« Voir mon dossier »).
- **Écran** : état du dossier (titre et explication par statut, date d'envoi, message de l'administration s'il y en a un) ; pièces exigées puis facultatives : fichiers déposés avec leur état (en attente, accepté, accepté mais expire bientôt, refusé avec motif, expiré, date d'expiration), formulaire de dépôt pour une pièce absente, refusée, expirée ou qui expire bientôt (si `upload_document`) ; « Envoyer mon dossier » après les pièces ; « Votre entreprise » en lecture.
- **États** : squelette pendant le chargement ; erreur « Page indisponible » avec « Réessayer » (`app/technicien/error.tsx`) ; après chaque dépôt, retrait ou envoi, la page est relue depuis l'API.
- **Non fait** : « Enregistrer » (modification des informations, `PATCH`) et « Télécharger » ; étapes graphiques du statut.
- **Données** : `GET /v1/me/technician-profile` (statut, motifs, `missing_requirements`, `allowed_actions`, justificatifs avec leurs propres `allowed_actions`), `GET /v1/technician-document-types` (justificatifs exigés ou facultatifs).
- **Affiche** : étapes (brouillon → envoyé → en instruction → accepté), motif d'une demande de complément ou d'un refus, liste des justificatifs exigés avec leur état (en attente, accepté, refusé, expiré, date d'expiration).

| Bouton | Affiché si (`allowed_actions`) | Action | Ensuite |
|---|---|---|---|
| Enregistrer (identité, adresse, présentation) | `update` | `PATCH /v1/me/technician-profile` | confirmation |
| Déposer un justificatif | `upload_document` | type, fichier, date d'expiration si demandée ; `POST /v1/me/technician-profile/documents` | justificatif listé « en attente » |
| Télécharger (par justificatif) | toujours | `GET /v1/me/technician-profile/documents/{id}/download` | fichier |
| Retirer (par justificatif) | justificatif : `archive` | `POST /v1/me/technician-profile/documents/{id}/archive` | justificatif retiré |
| Envoyer mon dossier | `submit` | `POST /v1/me/technician-profile/submit` | statut « envoyé » ; détail des pièces manquantes si refusé (`incomplete_profile`) |

### T03 `/technicien/competences` : compétences (F11)
- **Données** : `GET /v1/me/technician-profile/coverage` (compétences, zone, disponibilités, `allowed_actions`), `GET /v1/catalog/categories`, `GET /v1/catalog/equipment-types`.
- **Affiche** : arbre Chaud / Froid → catégories → types d'équipement, cases à cocher.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer mes compétences | `update` | `PUT /v1/me/technician-profile/skills` | confirmation |

### T04 `/technicien/zone` : zone d'intervention (F11)
- **Champs** : adresse de départ et rayon en kilomètres, ou départements couverts. Carte : fournisseur à décider (ADR).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer ma zone | `update` | `PUT /v1/me/technician-profile/service-area` | confirmation (adresse localisée) |

### T05 `/technicien/disponibilites` : horaires et absences (F11)
- **Données** : coverage (horaires), `GET /v1/me/technician-profile/time-off` (absences à venir ; `include_past` pour l'historique).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer mes horaires | `update` | `PUT /v1/me/technician-profile/availability` | confirmation |
| Ajouter une absence | toujours | début, fin ; `POST /v1/me/technician-profile/time-off` | absence listée |
| Annuler (par absence) | absence en cours ou à venir | `POST /v1/me/technician-profile/time-off/{id}/cancel` | absence retirée |

## Missions (dossier accepté)

### Interrupteur « En ligne / Hors ligne » (F14) — dans l'en-tête de toutes les pages de l'espace
- **Données** : `GET /v1/me/technician-profile/online-status`.
- Hors ligne, le technicien reçoit encore les propositions dans sa liste, sans notification (sauf urgences restées sans technicien).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Passer en ligne / Passer hors ligne | dossier accepté | `PUT /v1/me/technician-profile/online-status` | état mis à jour |

### T10 `/technicien/propositions` : propositions reçues (F14) — accueil de l'espace
- **Données** : `GET /v1/me/offers?status=` (onglets par statut : en attente par défaut, acceptées, puis les autres).
- **Affiche** : urgence, équipement, **ville et code postal**, distance, frais de déplacement, date de la proposition, mention « tarif relevé » (`price_increased`). Jamais l'adresse exacte ni le nom de l'établissement avant acceptation.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| (clic sur une proposition) | toujours | lien | `/technicien/propositions/{id}` |

### T11 `/technicien/propositions/{id}` : détail d'une proposition (F14) — lien des notifications
- **Données** : `GET /v1/offers/{id}` (avec `allowed_actions`) : description, équipement (type, marque, modèle, caractéristiques, problèmes connus), ville, distance, frais, date planifiée.

| Bouton | Affiché si (`allowed_actions`) | Action | Ensuite |
|---|---|---|---|
| Accepter la mission | `accept` | `POST /v1/offers/{id}/accept` | `/technicien/affectations/{id}` (voir la remarque) |
| Décliner | `decline` | `POST /v1/offers/{id}/decline` | retour à la liste |

Proposition prise par un autre technicien entre-temps : message « Cette mission vient d'être acceptée par un autre technicien » (`offer_not_available`).
Remarque : la réponse de l'acceptation ne contient pas l'identifiant de l'affectation ; le front la retrouve par `GET /v1/me/assignments` (même `service_request`). **À prévoir côté API** : renvoyer `assignment_id` dans la proposition acceptée.

### T12 `/technicien/affectations` : mes missions (F14)
- **Données** : `GET /v1/me/assignments` (en cours, terminées).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| (clic sur une mission) | toujours | lien | `/technicien/affectations/{id}` |

### T13 `/technicien/affectations/{id}` : mission en cours (F14, F15) — lien des notifications
Page de travail sur le terrain, pensée **pour le téléphone** (mobile d'abord, grands boutons).
- **Données** : `GET /v1/assignments/{id}` (demande complète : établissement, adresse, contact, consignes d'accès, équipement, description, photos ; état du départ et de l'arrivée, dernière distance ; `allowed_actions`), `GET /v1/assignments/{id}/diagnosis`, `GET /v1/assignments/{id}/quote` (404 tant qu'ils n'existent pas).
- **Blocs**, dans l'ordre du déroulé :
  1. **Mission** : adresse (lien vers l'application de navigation du téléphone), contact, consignes, équipement, photos (`GET /v1/assignments/{id}/attachments/{attachmentId}/download`).
  2. **Trajet et arrivée** : « en route », distance à l'établissement, présence sur place en cours de vérification (temps restant sur les 10 minutes), arrivée confirmée.
  3. **Diagnostic** (après l'arrivée) : cause identifiée oui / non, constat.
  4. **Devis** (après le diagnostic, facultatif) : lignes (pièce, main-d'œuvre, autre ; libellé, quantité, prix HT, TVA), 1 à 5 créneaux, « réparation possible tout de suite », note ; totaux calculés et affichés par l'API après envoi.
  5. **Suivi du devis** : statut, choix du restaurateur, créneau choisi, historique.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Je pars | `start_travel` | `POST /v1/assignments/{id}/start-travel` | « en route » ; le restaurateur est prévenu |
| Partager ma position | `send_position` | autorisation de géolocalisation du navigateur, puis envoi automatique **toutes les minutes** tant que la page est ouverte : `POST /v1/assignments/{id}/positions` (latitude, longitude, précision) par une action serveur | distance et temps restant mis à jour ; arrivée confirmée après 10 minutes à 200 m au plus |
| Envoyer le diagnostic | arrivée confirmée, pas encore de diagnostic | `POST /v1/assignments/{id}/diagnosis` | bloc devis ouvert ; le restaurateur est prévenu |
| Ajouter une ligne / un créneau | formulaire de devis | local | — |
| Envoyer le devis | diagnostic envoyé, pas encore de devis | `POST /v1/assignments/{id}/quote` | suivi du devis, compte à rebours de 15 minutes |
| Envoyer une nouvelle version | devis : `revise` (devis rouvert) | formulaire prérempli ; `POST /v1/assignments/{id}/quote/revise` | devis de nouveau « à planifier » |

Géolocalisation refusée ou indisponible : message expliquant que l'arrivée ne peut pas être confirmée sans position, et comment l'autoriser. Limite du web : l'envoi s'arrête si la page est fermée ou le téléphone verrouillé ; l'application mobile (F30) lèvera cette limite.
Prévu : se désister (`POST /v1/assignments/{id}/withdraw`, règles R01 et R02 ouvertes), intervention, pièces remplacées et compte rendu (F16), messagerie (F22), agenda (F21).
