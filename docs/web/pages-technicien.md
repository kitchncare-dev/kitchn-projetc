# Espace technicien

Organisation active de type `TECHNICIAN` (`espaces.md`). Adresses sous `/technicien`.
Pages **faites** : T02 à T05, T10 à T13, le profil (`/technicien/profil`) et les notifications (`/technicien/notifications`, P13) (2026-12-07). Seule T01 reste sous la forme de l'inscription commune (P03).

## Composition des pages (2026-12-23)
Identité « Le fronton et la touche » (`identite-visuelle.md`). Cette section dit **comment chaque page est composée aujourd'hui**. Plus bas, les mentions de pilules, de cartes par objet, de pastilles cuivre et de rangées de boutons décrivent des versions précédentes : seuls leurs contenus, leurs conditions et leurs appels restent valables.

| Page | Fronton | Corps |
|---|---|---|
| T00 Accueil | La mission la plus engagée : appareil, lieu, étape, « Ouvrir la mission » et l'itinéraire tant que le technicien n'est pas sur place. Sans mission : la proposition en attente, ou l'état en ligne | Missions en cours et propositions en lignes ; à venir dans la colonne d'appui |
| T02 Dossier | État du dossier et ce qui manque | Blocs de formulaire ; justificatifs en lignes, un dépôt par ligne |
| T03 à T05 | Titre, retour au profil | Blocs de réglage ; bouton d'enregistrement en fin de page |
| T10 Propositions | Titre, onglets | Ses propositions, un bon par offre : délai, appareil, ville, distance, montant perçu. Dessous, pour qui gère une équipe, l'attribution des demandes de l'équipe (ordre choisi par le propriétaire le 2026-12-24) ; carte « Autour de vous » repliée sur téléphone |
| T11 Proposition | Appareil, ville, distance, état, montant perçu | Panne, plaques « Où et quand » et « Équipement » ; réponse fixée au-dessus de la barre du bas sur téléphone, en colonne d'appui sur ordinateur. Les deux boutons passent l'un sous l'autre quand la largeur manque |
| T12 Missions | Titre, onglets En cours et Historique | Lignes |
| T13 Mission | Appareil, adresse, **étape réelle**, « Itinéraire » et « Appeler » | **L'action du moment** dans le seul bloc cerné, puis documents en trois cases, messages, trajet. Colonne d'appui : lieu et contact, panne, votre accord |
| Profil | Nom, vérification | Activité, réglages et rubriques en lignes |
| Pièces, Gérer mes pièces | Titre, onglets | Annonces en cartes (une offre à prendre) ; gestion en lignes |

**T13, ordre de l'action du moment** : trajet et code d'arrivée → rapport rapide → **devis** (avec, dessous, « Clôturer avec le rapport » s'il n'y a rien à réparer) → attente du choix du client → créneaux à proposer si le client planifie → démarrage → travaux et compte rendu. « Clôture » ne passe en tête que si le devis a expiré.

> Corrigé le 2026-12-24 : depuis le 2026-12-18, « Clôture » prenait la place du devis dès le rapport envoyé, et le formulaire de devis n'apparaissait plus nulle part. L'étape affichée en tête suit aussi le départ et l'arrivée sans recharger la page.


**Photo de profil (2026-12-18)** : section « Photo de profil » en tête de `/technicien/profil` : avatar (photo ou initiales), « Ajouter une photo » / « Remplacer la photo » (image seulement), « Retirer la photo » ; en ligne (`PUT`, `DELETE /v1/me/technician-profile/photo`, affichage par `GET /bff/technicien/photo`). Les restaurateurs servis la voient sur leur demande (R03) et dans leurs favoris (R30).

**Cadre de l'espace** (`apps/web/app/technicien/layout.tsx`, composants partagés avec le restaurateur dans `components/space/` et `components/notifications/`) :
- barre du haut : organisation, navigation (Accueil, Propositions, Missions, Profil ; en bas de l'écran sur téléphone, quatre colonnes), interrupteur « En ligne », cloche des notifications ;
- `/technicien` est l'accueil (T00) si le technicien peut opérer (`readiness.can_operate`), sinon redirige vers `/technicien/profil` ;
- les pages de missions affichent une explication et un lien vers le profil tant que le dossier ne permet pas d'opérer.

**Hors ligne** (ADR 0013) : compétences et horaires sont gardés sur l'appareil sans réseau (une nouvelle version en attente remplace la précédente) ; propositions et missions restent lisibles depuis le cache. Sont confirmés en ligne : zone (adresse à localiser), absences (période jugée par rapport à l'instant présent), interrupteur « En ligne », accepter / décliner, départ, positions, rapport et devis.
Tant que le dossier n'est pas **accepté**, seules les pages T01 à T05 sont ouvertes ; un bandeau rappelle l'état du dossier et ce qu'il reste à faire (`missing_requirements`).

## Inscription et dossier

### T01 `/technicien/inscription` : devenir technicien (F10)
Pour un compte **existant** sans profil technicien. **Remplacée** par `/bienvenue/technicien` (P10, faite le 2026-12-07) : l'espace technicien demande déjà une organisation technicienne, cette adresse ne peut donc pas l'accueillir. Un nouveau visiteur passe par `/inscription/technicien` (P03, **faite**), qui crée le compte, le profil et dépose les premiers justificatifs.
- **Champs** : raison sociale, SIRET (14 chiffres), adresse, téléphone et présentation facultatifs.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Créer mon profil | toujours | `POST /v1/me/technician-profile` (crée l'organisation technicienne indépendante et le dossier en brouillon) | l'organisation devient active ; `/technicien/dossier` |

Erreurs à prévoir : SIRET invalide (`invalid_siret`), SIRET déjà inscrit (`siret_taken`), profil déjà existant.

### T02 `/technicien/dossier` : mon dossier (F10)
- **Pièces facultatives repliées (2026-12-18, audit mobile)** : celles déjà déposées restent visibles ; les autres sont derrière « Ajouter une pièce facultative (N) » (≈ 1 000 px de moins sur téléphone).
- **Statut** : faite (`apps/web/app/technicien/dossier/`), **accueil de l'espace** tant que les propositions (T10) n'existent pas (`/technicien` y redirige). Le premier dépôt peut aussi se faire à la fin de `/inscription/technicien` (P03), dont l'écran final mène ici (« Voir mon dossier »).
- **Écran** : état du dossier (titre et explication par statut, date d'envoi, message de l'administration s'il y en a un) ; pièces exigées puis facultatives : fichiers déposés avec leur état (en attente, accepté, accepté mais expire bientôt, refusé avec motif, expiré, date d'expiration), dépôt dès le choix du fichier, sans bouton « Déposer » (demande du propriétaire, 2026-12-23 ; date d'expiration demandée d'abord si elle est exigée, le fichier part quand les deux sont là), pour une pièce absente, refusée, expirée ou qui expire bientôt (si `upload_document`) ; « Envoyer mon dossier » après les pièces ; « Votre entreprise » en lecture.
- **États** : squelette pendant le chargement ; erreur « Service indisponible » avec « Réessayer » (`app/technicien/error.tsx`) ; après chaque dépôt, retrait ou envoi, la page est relue depuis l'API.
- **Non fait** : « Enregistrer » (modification des informations, `PATCH`) et « Télécharger » ; étapes graphiques du statut.
- **Données** : `GET /v1/me/technician-profile` (statut, motifs, `missing_requirements`, `allowed_actions`, justificatifs avec leurs propres `allowed_actions`), `GET /v1/technician-document-types` (justificatifs exigés ou facultatifs).
- **Affiche** : étapes (brouillon → envoyé → en instruction → accepté), motif d'une demande de complément ou d'un refus, liste des justificatifs exigés avec leur état (en attente, accepté, refusé, expiré, date d'expiration).

| Bouton | Affiché si (`allowed_actions`) | Action | Ensuite |
|---|---|---|---|
| Enregistrer (identité, adresse, présentation) | `update` | `PATCH /v1/me/technician-profile` | confirmation |
| Choisir un fichier (dépôt immédiat) | `upload_document` | type, fichier, date d'expiration si demandée ; `POST /v1/me/technician-profile/documents` | justificatif listé « en attente » |
| Télécharger (par justificatif) | toujours | `GET /v1/me/technician-profile/documents/{id}/download` | fichier |
| Croix « Retirer » (par justificatif) | justificatif : `archive` | `POST /v1/me/technician-profile/documents/{id}/archive` | justificatif retiré |
| Envoyer mon dossier | `submit` | `POST /v1/me/technician-profile/submit` | statut « envoyé » ; détail des pièces manquantes si refusé (`incomplete_profile`) |

### Mes avis `/technicien/avis` (F23, 2026-12-10)
- **Statut** : faite (`apps/web/app/technicien/avis/`), depuis la ligne « Mes avis » du profil.
- **Affiche** : moyennes de ponctualité et d'efficacité/compétence (sur 5, au dixième) et nombre d'avis, puis chaque avis en détail (étoiles, commentaire ou « Commentaire masqué par l'administration. », date, sans le nom du client), « Signaler cet avis » et « Voir la mission ». Vide : « Aucun avis pour l'instant » et lien vers les missions. Pages de 20.
- **Données** : `GET /v1/me/reviews`. Signalement : voir T13.

### Profil `/technicien/profil` : point d'entrée du profil (F10, F11)
- **Statut** : faite (`apps/web/app/technicien/profil/`).
- **Affiche** : « Vous recevez des demandes », ou la liste des conditions manquantes (`readiness` : dossier accepté, compétences, zone, disponibilité) ; puis une ligne par rubrique avec son résumé : dossier (statut, pièces à fournir), compétences, zone (ville, rayon, départements), horaires et absences ; en dernier, « Mon compte » (`/technicien/compte`, P12 : coordonnées, mot de passe, appareils), aussi ouvert par le menu du profil.
- **Données** : `GET /v1/me/technician-profile/coverage`, `GET /v1/me/technician-profile`.

### T03 `/technicien/competences` : compétences (F11)
- **Statut** : faite (`apps/web/app/technicien/competences/`). Une famille cochée couvre ses sous-catégories et leurs types (affichés cochés et grisés) ; les types précis restants se filtrent par une recherche. Les types sont lus par `limit=100` : au-delà, une recherche côté API sera nécessaire. Lecture seule si `allowed_actions` ne contient pas `update`.
- **Données** : `GET /v1/me/technician-profile/coverage` (compétences, zone, disponibilités, `allowed_actions`), `GET /v1/catalog/categories`, `GET /v1/catalog/equipment-types`.
- **Affiche** : arbre Chaud / Froid → catégories → types d'équipement, cases à cocher.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer mes compétences | `update` | `PUT /v1/me/technician-profile/skills` | confirmation |

### T04 `/technicien/zone` : zone d'intervention (F11)
- **Champs** : adresse de départ et rayon en kilomètres, ou départements couverts. Carte : fournisseur à décider (ADR).
- **Statut** : faite sans carte (`apps/web/app/technicien/zone/`) : adresse, rayons courants (10, 20, 30, 50, 100 km, 30 par défaut) ou rayon libre, départements entiers. Adresse avec suggestions (2026-12-18, ADR 0017 : choisir une adresse remplit la rue, le code postal et la ville). Messages de l'API affichés tels quels (`address_not_found`, `unsupported_territory`, `geocoding_unavailable`).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer ma zone | `update` | `PUT /v1/me/technician-profile/service-area` | confirmation (adresse localisée) |

### T05 `/technicien/disponibilites` : horaires et absences (F11)
- **Données** : coverage (horaires), `GET /v1/me/technician-profile/time-off` (absences à venir ; `include_past` pour l'historique).
- **Statut** : faite (`apps/web/app/technicien/disponibilites/`). Interrupteur général, « À toute heure » ou horaires fixes (du lundi au vendredi, 8 h à 18 h proposés la première fois, plusieurs plages par jour). Absences saisies en journées entières, heure de Paris (fin envoyée à minuit du lendemain) ; « Annuler » dans la confirmation après un retrait recrée l'absence. Un créneau de quelques heures bloqué depuis le calendrier (T14) y figure avec ses heures. L'historique (`include_past`) n'est pas affiché.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer mes horaires | `update` | `PUT /v1/me/technician-profile/availability` | confirmation |
| Ajouter une absence | toujours | début, fin ; `POST /v1/me/technician-profile/time-off` | absence listée |
| Annuler (par absence) | absence en cours ou à venir | `POST /v1/me/technician-profile/time-off/{id}/cancel` | absence retirée |

## Missions (dossier accepté)

### Interrupteur « En ligne / Hors ligne » (F14) — dans l'en-tête de toutes les pages de l'espace
- **Données** : `GET /v1/me/technician-profile/online-status`.
- En ligne automatiquement pendant ses horaires ; le bouton met en pause jusqu'à la fin du créneau. Hors horaires, le bouton met en ligne pour 30 minutes, prolongées par l'activité dans l'application (2026-12-10).
- Hors ligne, le technicien voit encore les propositions dans sa liste, sans notification, et doit passer en ligne pour en accepter une.
- **Statut** : fait (`components/technician/online-toggle.tsx`), affiché seulement si le technicien peut opérer. L'état affiché est celui renvoyé par l'API, partagé avec T11 (`lib/technician/online-store.ts`) ; échéance affichée (« jusqu'à HH:MM », « pause jusqu'à HH:MM », à partir de `sm`, et dans le libellé accessible). Signal d'activité (`POST /v1/me/technician-profile/presence`) toutes les 5 minutes tant que la page est visible, au retour sur la page et à l'échéance.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Passer en ligne / Passer hors ligne | dossier accepté | `PUT /v1/me/technician-profile/online-status` | état mis à jour |

### T00 `/technicien` : accueil (F14)
- **Statut** : faite (2026-12-10, `apps/web/app/technicien/page.tsx`, `home-board.tsx`), à la demande du propriétaire : une mission acceptée se retrouve sans passer par l'onglet Missions.
- **Données** : `GET /v1/me/assignments` et `GET /v1/me/offers?status=PENDING`, lus par le serveur puis gardés dans les mêmes caches que T12 et T10 (clés `technician-assignments` et `technician-offers`, routes `/bff/technicien/missions` et `/bff/technicien/propositions`). La copie du serveur, plus récente, remplace aussitôt celle de l'appareil : une mission acceptée à l'instant apparaît sans attendre la relecture (même correctif sur T12).
- **Contenu**, dans l'ordre : date et **titre de contexte** (2026-12-18, audit mobile : « N missions en cours », sinon « N propositions en attente », sinon « Aucune mission en cours », calculé sur le cache de l'appareil ; remplace « Bonjour, prénom ») ; **Missions en cours** (mêmes lignes que T12 ; les interventions planifiées des jours suivants n'y sont pas) ; **À venir** (2026-12-10) : les 3 rendez-vous les plus proches, interventions planifiées et **réparations au créneau choisi** après un devis (`GET /v1/me/schedule`, cache `schedule`, route `/bff/technicien/planning`), lien vers la mission ; le calendrier (T14) s'ouvre par une **icône ronde à côté du titre « À venir »** (2026-12-18, demande du propriétaire, à la place du bouton en bas) ; puis **Autour de vous** (mini-carte, voir ci-dessous, 320 px de haut) ; enfin **Propositions** (nombre en attente, bouton vers T10).
- **Plus de carte sur l'accueil** (2026-12-17, demande du propriétaire : peu pratique sur téléphone) : la carte « Autour de vous » n'est plus que sur T10.
- **États** : squelette ; sans mission, phrase « Aucune mission en cours » ; hors ligne ou relecture impossible, date de la copie affichée ; nombre de propositions indisponible signalé sans bloquer les missions ; erreur de la page : `app/technicien/error.tsx`.

### T14 `/technicien/planning` : calendrier (F21)
- **Statut** : faite (2026-12-10, `apps/web/app/technicien/planning/`), même composant que R05 : grille du mois en tuiles, toucher un jour ouvre une tuile avec ses rendez-vous (2026-12-19, voir R05), liste du mois dessous ; chaque rendez-vous mène à la mission (T13). Lisible hors ligne (cache `schedule`).
- **Disponibilité** (2026-12-23, `components/schedule/day-availability.tsx`) : point gris en haut à gauche d'un jour qui a un créneau bloqué, tuile grisée si toute la journée l'est, légende sous la grille. La tuile du jour montre les horaires habituels et les créneaux bloqués. Confirmé en ligne ; hors ligne, lecture seule. Jours passés : rien à bloquer.
- **Données** : `GET /v1/me/schedule`, `GET /v1/me/technician-profile/coverage` (si elle échoue, les rendez-vous restent affichés et une phrase le dit).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Bloquer un créneau | `update`, jour présent ou à venir, pas déjà bloqué en entier | toute la journée ou début et fin, motif facultatif ; `POST /v1/me/technician-profile/time-off` | créneau affiché ; les rendez-vous déjà pris sont maintenus |
| Libérer (par créneau) | `update`, jour présent ou à venir | `POST …/time-off/{id}/cancel` | créneau retiré, « Annuler » dans la confirmation |

### T10 `/technicien/propositions` : propositions reçues (F14)
- **Audit mobile (2026-12-18)** : la **liste passe avant la carte** ; « Autour de vous » est repliée derrière « Afficher la carte » (nombre de points indiqué), pour ne plus pousser une liste vide hors de l'écran. Sans fond de carte (hors ligne, tuiles injoignables), aplat clair neutre au lieu du rectangle noir. Boutons de zoom remis à 44 px (la feuille de MapLibre les ramenait à 29 px).
- **Données** : `GET /v1/me/offers?status=` (onglets par statut : en attente par défaut, acceptées, puis les autres).
- **Statut** : faite (`apps/web/app/technicien/propositions/`). Onglets En attente, Acceptées, Déclinées, Expirées (l'onglet « Prises par un autre » est retiré le 2026-12-10, demande du propriétaire ; l'API garde le statut `TAKEN`). **Pastille d'urgence en couleur** (2026-12-10) : urgente en rouge (`destructive`), planifiée en cuivre (`primary`), normale à l'encre (pilule pleine `foreground`) ; le bleu demandé n'existe pas dans la palette (kitchn-design), le cuivre le remplace. Liste en cache (`GET /bff/technicien/propositions`, clé `technician-offers` ; lisible hors ligne, avec la date de la copie), relue toutes les 30 secondes sur l'onglet « En attente ». Rappel vers le profil quand le technicien ne reçoit pas de nouvelle proposition.
- **Affiche** : note « Vous êtes hors ligne… » quand le technicien est hors ligne (onglet « En attente ») ; urgence, équipement, **ville et code postal**, distance, **montant perçu** pour le déplacement (`technician_fee_cents`, commission déduite), date de la proposition, mention « tarif relevé » (`price_increased`). Jamais l'adresse exacte ni le nom de l'établissement avant acceptation ; la mini-carte place toutefois chaque proposition à sa position exacte (choix du propriétaire, 2026-12-15).
- **Autour de vous** (onglet « En attente », entre les onglets et la liste ; 2026-12-15, refaite le 2026-12-17 à la demande du propriétaire ; `components/technician/mission-map.tsx` et `mission-map-canvas.tsx`) : carte MapLibre GL sur fond OpenFreeMap en 2D (ADR 0015), qui suit le thème du site (2026-12-18) : style `positron` (clair) en thème clair, `dark` en thème sombre, changé sans recharger la page quand le thème change, 384 px de haut, chargée seulement à l'affichage ; zoom par boutons en pilule (44 px), gestes coopératifs (deux doigts sur téléphone), ni rotation ni inclinaison.
  - **Sans légende** : les formes se comprennent seules. **Épingle maison** (tête claire arrondie posée sur une courte tige, pointe sur le lieu) = point de départ de la zone (`start`), **flèche de navigation claire avec halo qui respire** (2026-12-18, demande du propriétaire ; halo arrêté si le mouvement est réduit) = position actuelle, ajoutée quand la localisation est déjà autorisée sur l'appareil ; sinon la maison seule (repères redessinés le 2026-12-18, sous les autres points) ; **rond** = proposition en attente, **carré** = mission acceptée, à leur **position exacte** ; cuivre dans la zone, gris neutre en dehors (`in_zone`). Plus de surbrillance de la zone (retirée le 2026-12-17).
  - **Zone** (2026-12-18, demande du propriétaire : plus de sélecteur « Zone ») : autour de la position actuelle si la localisation est autorisée (`watchPosition`, relecture dès 500 m de déplacement), sinon autour du point de départ (`zone=START`). La carte ne demande jamais elle-même la localisation.
  - **« Agrandir »** : carte en **plein écran** (fenêtre au-dessus de la page, gestes de la carte libres, titre et bouton rond « Fermer la carte » en haut ; Échap ferme). C'est le seul bouton de la carte, avec le zoom. Une seule carte à la fois : la carte de la page laisse sa place pendant le plein écran.
  - **Bulle** (en ligne et en plein écran) : toucher un point ouvre une bulle attachée au point : équipement, ville, **montant perçu** (`technician_fee_cents`, commission déduite) et **distance** ; « Voir » (proposition T11 ou mission T13) et « **Y aller** », un lien unique ouvert par l'application de navigation de l'appareil, sans marque imposée (2026-12-18) : lien `geo:` (Android : le téléphone propose les applications installées ou ouvre celle par défaut), `maps:` sur iPhone, iPad et Mac (application de plan du système). Toucher la carte ferme la bulle.
  - Données : `GET /v1/me/mission-map` (lue par le serveur, puis cache client clé `technician-mission-map`, route `/bff/technicien/carte?latitude=&longitude=&zone=`, relue chaque minute ; points lisibles hors ligne avec la date de la copie, sans fond de carte). États : squelette, vide (« Aucune proposition ni mission pour le moment. »), point de départ non localisé (lien « Vérifier ma zone »), erreur (« Carte indisponible » et « Réessayer »), fond injoignable (« Fond de carte indisponible… : les points restent placés »), WebGL absent (message, la liste reste), missions sans position comptées sous la carte.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| (clic sur une proposition) | toujours | lien | `/technicien/propositions/{id}` |

### T11 `/technicien/propositions/{id}` : détail d'une proposition (F14) — lien des notifications
- **Données** : `GET /v1/offers/{id}` (avec `allowed_actions`) : description, équipement (type, marque, modèle, caractéristiques, problèmes connus), ville, distance, montant perçu (« Vous percevez pour le déplacement »), date planifiée ; `GET /v1/me/technician-profile/online-status`.

| Bouton | Affiché si (`allowed_actions`) | Action | Ensuite |
|---|---|---|---|
| Accepter la mission | `accept`, technicien en ligne | `POST /v1/offers/{id}/accept` | `/technicien/affectations/{id}` (voir la remarque) |
| Passer en ligne et accepter | `accept`, technicien hors ligne (note « il faut être en ligne pour l'accepter ») | `PUT …/online-status` puis `POST /v1/offers/{id}/accept` | idem |
| Décliner | `decline` | `POST /v1/offers/{id}/decline` | retour à la liste |

- **Statut** : faite (`apps/web/app/technicien/propositions/[id]/`). Barre des boutons **collée en bas de l'écran** au défilement (au-dessus de la barre de navigation sur téléphone, ombre `shadow-md`, 2026-12-10) : « Accepter » reste à portée de pouce pendant la lecture de l'annonce. Accepter porte une clé `Idempotency-Key` (la même à chaque nouvel essai) ; décliner se confirme en deux temps.

Proposition prise par un autre technicien entre-temps : message « Cette mission vient d'être acceptée par un autre technicien » (`offer_not_available`).
**Lien vers la mission** (2026-12-10) : une proposition acceptée porte `assignment_id` (API) ; dans T10, sa carte mène directement à la fiche de mission (mention « Acceptée » seule depuis le 2026-12-10) et T11 affiche le bouton « Voir la fiche de mission », que la mission soit en cours ou terminée. Après « Accepter », la redirection utilise ce même `assignment_id`.

### T12 `/technicien/affectations` : mes missions (F14)
- **Onglets** (2026-12-10, demande du propriétaire : une mission clôturée doit rester trouvable) : « En cours » (par défaut) et « Historique » (`?onglet=historique&page=`), en pilules.
- **Historique** : `GET /v1/me/interventions` (20 par page, plus récentes d'abord) : équipement, date de clôture, issue (« Réparation faite » ou « Clôturée avec le rapport »), établissement et ville ; chaque carte ouvre la fiche T13 de la mission terminée. Lu en ligne (pas de cache client). Vide : « Aucune mission terminée ».
- **Données** : `GET /v1/me/assignments` (en cours), `GET /v1/me/interventions` (terminées).
- **Statut** : faite pour les missions **en cours** (`apps/web/app/technicien/affectations/`) : l'API ne renvoie que les affectations actives. Chaque ligne montre l'étape (à démarrer, en route, arrivée en vérification, sur place). Liste en cache (`GET /bff/technicien/missions`, clé `technician-assignments`) : adresse et contact lisibles hors ligne.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| (clic sur une mission) | toujours | lien | `/technicien/affectations/{id}` |

### T13 `/technicien/affectations/{id}` : mission en cours (F14, F15, F16, F22) — lien des notifications
- **Mise en page compacte (2026-12-18, audit mobile ; la page faisait 2 400 px et « Démarrer l'intervention » était en bas)** : titre = **nom de l'équipement** ; ligne urgence et montant ; pastille d'étape ; pilules **Itinéraire** (lien de navigation vers l'adresse), **Appeler**, **Devis** (panneau, quand il existe et n'est pas l'action du moment). Puis **l'action du moment** en premier (intervention, démarrage, clôture, rapport rapide, devis ou trajet), mise en avant. Le reste est en lignes repliables : Messages, « Lieu et contact », « Panne », « Trajet et arrivée », « Rapport rapide », « Intervention », puis « Proposition acceptée » (ligne qui ouvre la proposition : ce n'est plus un faux bouton). Sans position GPS, message neutre (« saisissez le code donné par le client ») au lieu d'une alerte rouge avant toute action.
Page de travail sur le terrain, pensée **pour le téléphone** (mobile d'abord, grands boutons).
- **Type de lieu** (2026-12-10) : affiché sous le nom de l'établissement (« Cantine d'entreprise »…), comme dans la liste T10 et la proposition T11 (« Type de lieu »), dès avant l'acceptation, et sur une mission terminée (bloc « Lieu », 2026-12-13) ; les consignes d'accès restent montrées après l'acceptation.
- **Photo pour trouver le lieu** (2026-12-18) : si le restaurateur en a joint une (`place.has_access_photo`), miniature sous les consignes d'accès, dans « Lieu et contact », ouverte dans le lecteur de médias (`/bff/technicien/missions/{id}/photo-acces`, lien temporaire de `GET /v1/assignments/{id}/access-photo`).
- **Avis du client** (F23, 2026-12-10) : sur une mission terminée, bloc « Avis du client » (ancre `#avis`, lien de la notification `review.created`) : étoiles, commentaire, date ; « Signaler cet avis » ouvre un motif facultatif et « Signaler » (confirmé en ligne, `POST /v1/assignments/{id}/review/report`), puis « Signalé le …, en attente de l'administration » ou la décision. Données : `GET /v1/assignments/{id}/review`.
- **Statut** : faite (`apps/web/app/technicien/affectations/[id]/`). Bouton « Appeler » (lien `tel:`) ; pièces jointes en vignettes ouvertes dans le lecteur de médias, fichier relayé par `/bff/technicien/missions/{id}/pieces/{pieceId}` ; heure de confirmation de l'arrivée (`confirms_at`) ; fiche de l'équipement repliée une fois sur place ; brouillon du devis gardé sur l'appareil (stockage local) jusqu'à l'envoi ; totaux du devis affichés tels que l'API les calcule. **Non fait** : lien vers l'application de navigation (à décider avec la carte, ADR), historique du devis.
- **Messages (F22, 2026-12-10)** : ligne « Messages » juste sous l'en-tête de la mission, avec une **pastille cuivre** du nombre de messages non lus (`unread_count`, relu toutes les 15 secondes) ; elle ouvre la messagerie **en plein écran** sur téléphone (grande fenêtre sur ordinateur), composant `components/messages/conversation-sheet.tsx`. Les messages ne sont lus que messagerie ouverte (`POST /bff/technicien/missions/{id}/messages/read`). Avant : bloc en fin de page (ancre `#conversation` ; lecture impossible : « Messages indisponibles pour le moment » et « Réessayer »), même composant que R03 (`components/messages/conversation.tsx`) : messages du technicien à droite, ceux du restaurant à gauche, photo depuis l'appareil, envoi confirmé en ligne (`lib/technician/message-actions.ts`), relecture toutes les 5 secondes (`GET /bff/technicien/missions/{id}/messages`). Mission terminée : la messagerie **reste ouverte** (2026-12-10) ; le bandeau rappelle que liens, e-mails et numéros de téléphone sont refusés (modération de l'API, message d'erreur affiché sous le message non envoyé).
- **Données** : `GET /v1/assignments/{id}` (demande complète : établissement, adresse, contact, consignes d'accès, équipement, description, photos ; état du départ et de l'arrivée, dernière distance ; `allowed_actions`), `GET /v1/assignments/{id}/diagnosis`, `GET /v1/assignments/{id}/quote` (404 tant qu'ils n'existent pas).
- **Blocs**, dans l'ordre du déroulé :
  1. **Mission** : adresse (lien vers l'application de navigation du téléphone), contact, consignes, équipement, photos (`GET /v1/assignments/{id}/attachments/{attachmentId}/download`).
  2. **Trajet et arrivée** : « en route », distance à l'établissement, présence sur place en cours de vérification (temps restant sur les 10 minutes), arrivée confirmée (« par le code du client » le cas échéant). Champ « Code du client » (4 chiffres, clavier numérique) et bouton en contour « Valider mon arrivée » (`enter_start_code`, `POST /v1/assignments/{id}/arrival-code`), avant comme après « Je pars » : l'arrivée est confirmée tout de suite (2026-12-09).
  3. **Diagnostic** (après l'arrivée) : cause identifiée oui / non, constat.
  4. **Devis** (après le diagnostic, facultatif) : lignes (pièce, main-d'œuvre, autre ; libellé, quantité, prix HT, TVA), « réparation possible tout de suite » (cochée par défaut), 1 à 5 créneaux **seulement si elle est décochée** (2026-12-10 ; cochée : aucun créneau, le client peut quand même planifier et le technicien proposera alors ses créneaux), note ; totaux calculés et affichés par l'API après envoi.
  5. **Suivi du devis** : statut, choix du restaurateur, créneau choisi, historique.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Je pars | `start_travel` | `POST /v1/assignments/{id}/start-travel` (position du moment si disponible) | « en route », heure d'arrivée prévue ; le restaurateur est prévenu |
| Je suis toujours en route | `confirm_on_the_way` | `POST /v1/assignments/{id}/confirm-on-the-way` | question masquée, nouvelle heure prévue |
| Me désister | `withdraw` | confirmation, puis `POST /v1/assignments/{id}/withdraw` | retour à `/technicien/affectations` |
| Partager ma position | `send_position` | autorisation de géolocalisation du navigateur, puis envoi automatique **toutes les minutes** tant que la page est ouverte : `POST /v1/assignments/{id}/positions` (latitude, longitude, précision) par une action serveur | distance et temps restant mis à jour ; arrivée confirmée après 10 minutes à 200 m au plus |
| Envoyer le diagnostic | arrivée confirmée, pas encore de diagnostic | `POST /v1/assignments/{id}/diagnosis` | bloc devis ouvert ; le restaurateur est prévenu |
| Ajouter une ligne / un créneau | formulaire de devis | local | — |
| Envoyer le devis | diagnostic envoyé, pas encore de devis | `POST /v1/assignments/{id}/quote` | suivi du devis, compte à rebours de 15 minutes |
| Envoyer une nouvelle version | devis : `revise` (devis rouvert) | formulaire prérempli ; `POST /v1/assignments/{id}/quote/revise` | devis de nouveau « à planifier » |
| Envoyer mes créneaux | devis : `propose_slots` (à planifier, envoyé sans créneau) | 1 à 5 créneaux ; `POST /v1/assignments/{id}/quote/slots` | le client choisit un créneau ; nouveau délai de 48 h |

Géolocalisation refusée ou indisponible : message invitant à l'autoriser ou à saisir le code du client. Limite du web : l'envoi s'arrête si la page est fermée ou le téléphone verrouillé ; l'application mobile (F30) lèvera cette limite.
**Mission terminée** (2026-12-10) : la demande complète n'est plus lisible (`GET /v1/assignments/{id}` : 404) ; la fiche montre le résumé `GET /v1/me/interventions/{id}` (équipement, date de clôture, issue, établissement et adresse, panne ; ni contact, ni consignes, ni pièces jointes), le rapport rapide, le devis, le compte rendu et les messages.
**En-tête de la mission** (2026-12-10, demande du propriétaire, sur le modèle de R03) : sous l'étape, une rangée de pilules qui ouvrent un panneau. Mission en cours : « Proposition acceptée » (date d'acceptation, urgence, déplacement perçu). Mission terminée : « Proposition acceptée », « Rapport », « Devis » (avec « Télécharger le devis ») et « Compte rendu », grisés avec « aucun rapport » / « aucun devis » s'ils n'existent pas ; puis la ligne « Messages », le lieu et la panne. `GET /v1/me/interventions/{id}` porte `technician_fee_cents`.
**Devis téléchargeable** (2026-12-10) : devis accepté (`ACCEPTED` ou `SCHEDULED`, mission en cours ou terminée) : bouton « Télécharger le devis » vers `/technicien/affectations/{id}/devis`. Document : société du technicien, numéro et date d'acceptation, client (établissement et adresse), équipement, lignes (désignation, quantité, prix HT, TVA, total HT), totaux de l'API ; case « Inclure le déplacement dans le total » (cochée par défaut) : ajoute le déplacement et le « Total à payer » (`total_with_travel_fee_cents`) ; décochée : « Frais de déplacement facturés à part ». « Télécharger en PDF » ouvre l'impression du navigateur (« Enregistrer au format PDF ») : seul le document s'imprime. Aucune bibliothèque PDF ajoutée.
**Intervention (F16, fait le 2026-12-08)** : `intervention-work.tsx`, actions `lib/technician/intervention-actions.ts`, lecture `GET /v1/assignments/{id}/intervention` (404 avant le démarrage).
- **Démarrer** : bloc « Intervention » quand le devis est accepté (sans code) ou planifié : champ « Code de démarrage » (4 chiffres, clavier numérique) **ou** présence sur place (2026-12-09) : la page envoie la position toutes les minutes (`send_position`) et affiche l'état de `scheduled_start` (« démarrage sans code possible vers HH:MM ») ; présence confirmée : le champ devient « (facultatif) », « Démarrer l'intervention » suffit tant que le technicien reste sur place (la position continue de partir ; l'API exige une position de moins de 2 minutes dans le rayon). `POST /v1/assignments/{id}/intervention`. Code faux ou bloqué : message de l'API sous le bouton.
- **En cours** : le bloc passe en tête de page. Photos avant / après (une à la fois, appareil photo du téléphone, `POST …/intervention/photos` en multipart avec `Idempotency-Key` ; « Retirer » : `POST …/photos/{photoId}/remove` ; ouverture par `/bff/technicien/missions/{id}/photos/{photoId}`). Compte rendu : travaux faits, équipement remis en service (oui / non), pièces remplacées (libellé, référence facultative, quantité ; **préremplies avec les pièces du devis** tant que rien n'est enregistré, modifiables, ajout hors devis possible), remarque ; « Enregistrer » (`PUT …/intervention/report`).
- **Terminer l'intervention** : confirmation courte (« La demande est clôturée et le client reçoit le compte rendu »), puis enregistrement du compte rendu s'il a changé et `POST …/intervention/complete` avec `Idempotency-Key` (la même à chaque nouvel essai). Ensuite l'API ne donne plus la demande au technicien : la page montre le seul **compte rendu en lecture**.
- **Clôturer avec le rapport** : bloc « Clôture » quand le diagnostic est envoyé, sans devis ou avec un devis refusé ou expiré ; confirmation, `POST /v1/assignments/{id}/close` avec `Idempotency-Key`, retour à la liste des missions.
- Tout se confirme en ligne (ADR 0013) : boutons inactifs hors ligne, texte saisi gardé dans les champs.

**Retard et désistement (R24, 2026-12-15)** (`travel-tracker.tsx`) : « Je pars » envoie la position du moment si le navigateur la donne en 5 s (`{ position }`, sinon `{}`) ; ligne « Arrivée prévue vers HH:MM » (« retard signalé au client » une fois l'heure dépassée). Question de l'API (`confirm_on_the_way`) : bloc `role="alert"` à filet cuivre à gauche, « Êtes-vous toujours en route ? », heure limite (`lateness.reply_before`) et bouton principal « Je suis toujours en route » (`POST /v1/assignments/{id}/confirm-on-the-way`, avec la position si possible), confirmé en ligne. « Me désister » (`withdraw`, bouton discret en rouge sous le trajet) : confirmation (« La demande est proposée aussitôt aux autres techniciens. Aucun frais de déplacement ne vous est dû. »), `POST /v1/assignments/{id}/withdraw`, retour à la liste des missions.

Prévu : messagerie (F22), liste des interventions terminées (faite le 2026-12-10, onglet « Historique » de T12).

### T20 `/technicien/finances` : finances (F17)
- **Statut** : faite (2026-12-17), avant le paiement. Recettes du mois : bascule « Perçu » (déplacement moins la commission, devis en entier) / « Payé par le client » ; détail HT et TVA des réparations ; écart avec le mois précédent ; mêmes trois onglets que R40 (Résumé avec camembert, Opérations paginées par l'API, Historique paginé, chacun lu à l'ouverture de son onglet) ; opérations (vers T13) ; export CSV produit par l'API, avec la colonne « Perçu ». Accès depuis le profil. Lisible hors ligne pour les mois déjà ouverts.
