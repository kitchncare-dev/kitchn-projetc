# Espace restaurateur

Organisation active de type `CUSTOMER` (`espaces.md`). Adresses sans préfixe. `{org}` désigne l'organisation active.
Pages **faites** : R00 (accueil), R01 (liste des demandes) et R02 (nouvelle demande), avec la navigation de l'espace et le bandeau « Adresse e-mail non vérifiée » (2026-12-05) ; R10 (équipements), R11 (ajout d'équipements) et P13 (notifications, `pages-communes.md`) (2026-12-07) ; R03 (suivi d'une demande), R12 (fiche d'un équipement), R20 et R21 (établissements), R30 (organisation) (2026-12-07). P12 `/compte` (mon compte, `pages-communes.md`) est faite (2026-12-08). Les autres sont **à faire** ; l'API de chaque page est **faite** sauf mention contraire.
Rappel : sans `establishment.access_all`, un membre ne voit que les établissements qui lui sont attribués (l'API filtre déjà).

## Navigation de l'espace (faite)
- **En haut** : à gauche, le profil (initiales, organisation, nom ; menu avec l'adresse e-mail, « Mon compte », « Établissements » (R20), « Organisation » (R30) et « Se déconnecter », fermé par Échap ou clic en dehors) ; à droite, la cloche vers `/notifications` avec le nombre de non-lues (composant client `components/customer/notification-bell.tsx`, relu toutes les minutes par `GET /bff/notifications/non-lues` et baissé dès qu'une notification est lue, même hors ligne) (`GET /v1/me/notifications/unread-count`, absent si l'API ne répond pas).
- **En bas sur téléphone** (dans l'en-tête à partir de `md`) : Accueil, Demandes, Équipements ; la rubrique ouverte est marquée (`aria-current`).
- Code : `app/(restaurateur)/layout.tsx`, `components/customer/`.

## Accueil

### R00 `/accueil` : accueil de l'espace
- **Statut** : faite (`apps/web/app/(restaurateur)/accueil/`). `/` et la connexion y mènent un restaurateur.
- **Affiche** : date du jour, **nom de l'établissement** en titre (2026-12-18, à la place de « Bonjour, {prénom} »), « Un équipement en panne ? » et le bouton « Demander une intervention » (permission `request.create` ; sinon une phrase explique qu'il faut demander ce droit).
- **Interventions en cours** (2026-12-25, demande du propriétaire), au-dessus de « Un équipement en panne ? », avec la permission `request.read` : chaque intervention acceptée et pas terminée, en carte vers le suivi R03 : étape en pilule (cuivre si le restaurateur doit choisir et en a le droit), équipement, heure d'arrivée prévue ou fin du délai de choix, technicien (« Prénom N. ») et établissement. Étapes, calculées par l'API : technicien trouvé, en route, sur place, diagnostic envoyé, devis à valider, créneau à choisir, en attente du technicien, devis accepté, réparation en cours, réparation à démarrer (créneau passé). Un rendez-vous futur reste dans « À venir » jusqu'au départ du technicien. **Rien n'est affiché s'il n'y a pas d'intervention en cours.** Données : `GET /v1/organizations/{org}/ongoing-interventions` lu par le serveur, puis cache client (`GET /bff/interventions-en-cours`, clé `ongoing-interventions`), relu toutes les 30 s pendant une intervention, toutes les minutes sinon (page visible) ; lisible hors ligne avec la date de la copie. Code : `components/customer/ongoing-interventions.tsx`.
- **À venir** (2026-12-10, demande du propriétaire) : avec la permission `request.read`, les **3 rendez-vous les plus proches** (demandes planifiées à leur date, réparations au créneau choisi sur le devis) en cartes (équipement ; jour et heure, nature ; établissement et ville), lien vers le suivi R03 ; accès au calendrier par une **icône ronde à côté du titre « À venir »** (2026-12-18, demande du propriétaire, à la place du bouton « Voir le calendrier » en bas ; nom accessible « Voir le calendrier », avec le nombre de rendez-vous en plus). Données : `GET /v1/organizations/{org}/schedule` lu par le serveur, puis cache client (`GET /bff/planning`, clé `schedule`, par organisation et utilisateur) : lisible hors ligne avec la date de la copie. Vide : phrase explicative ; planning indisponible : message et « Réessayer », sans bloquer l'accueil.

### R05 `/planning` : calendrier (F18, F21)
- **Statut** : faite (2026-12-10, `apps/web/app/(restaurateur)/planning/`, composant commun avec T14 `components/schedule/schedule-calendar.tsx`). Rubrique « Accueil » de la navigation.
- **Affiche** (refait le 2026-12-19 d'après un modèle fourni par le propriétaire) :
  - **Grille du mois en tuiles** (lundi en premier) : jours de la semaine en pilules grises ; chaque jour est une tuile nette avec son numéro et une pastille cuivre de 12 px, ou le nombre de rendez-vous à partir de deux (2026-12-24) ; aujourd'hui est encadré ; les jours passés sont grisés ; les cases hors du mois sont en pointillés. Mois précédent et suivant en boutons ronds ; le mois glisse sur le côté.
  - **Toucher un jour** ouvre une tuile par-dessus le calendrier, qui grandit depuis le jour touché. Elle affiche le jour de la semaine (ou « Aujourd'hui »), la date en grand, le nombre de rendez-vous et leurs cartes (lien vers le suivi). Sans rendez-vous : « Rien de planifié ce jour-là. » La tuile couvre au moins le calendrier et s'allonge si la liste est longue. La croix ou Échap la ferment et rendent le focus au jour.
  - **Sous le calendrier** : les rendez-vous du mois, groupés par jour (« Aujourd'hui », « Demain », puis la date). Vide : « Rien de planifié ce mois-ci » ou « pour le moment ».
  - Mouvements coupés si l'appareil demande moins d'animations.
- **Données** : `GET /v1/organizations/{org}/schedule`, même cache que R00.

## Demandes d'intervention

### R01 `/demandes` : liste des demandes (F13)
- **Cartes compactes (2026-12-18, audit mobile)** : équipement et date sur la première ligne ; statut coloré par phase (recherche : neutre ; technicien trouvé, en cours : encre ; terminée : contour ; sans technicien, annulée : rouge ; action attendue : couleur d'action), « Urgente » en pastille rouge sur la même ligne ; l'établissement n'est rappelé que si la liste en compte plusieurs.
- **Vues (2026-12-18, demande du propriétaire)** : trois onglets « En cours » (par défaut : recherche, technicien trouvé, sur place, sans technicien ; `phase=ACTIVE`), « Clôturées » (terminées et annulées, de la plus récente clôture à la plus ancienne, date « Terminée le / Annulée le » ; `phase=CLOSED`) et « Brouillons » (`?vue=en-cours|cloturees|brouillons`). Dans « Clôturées », une prestation que l'utilisateur peut encore noter (`GET /v1/organizations/{org}/reviewable-requests`) porte un bouton « Noter » (contour, étoile) avec « Jusqu'au {date} », qui ouvre R03 à l'ancre `#avis`.
- **Statut** : faite (`apps/web/app/(restaurateur)/demandes/`), en lecture seule. Vue (`?vue=`, remplace le filtre par statut), 20 demandes par page (`?page=`), du plus récent au plus ancien ; mention « Décision attendue » quand `allowed_actions` contient `accept_price_increase`. États : squelette, liste vide (avec ou sans filtre), rôle sans `request.read`, erreur « Le four a surchauffé » (`app/error.tsx`).
- Bouton « Nouvelle demande » (permission `request.create`). `?envoyee=1` affiche encore « Demande envoyée », mais R02 n'y renvoie plus depuis le 2026-12-10 (il ouvre le suivi R03).
- **Hors ligne** (ADR 0013) : premier affichage rendu par le serveur, puis liste dans le cache client (`GET /bff/demandes`, clé `service-requests`) : lisible hors ligne, même après rechargement (service worker), avec « Hors ligne : liste du … ». Les brouillons gardés sur l'appareil apparaissent en tête, « En attente d'envoi ». Un brouillon envoyable (`submit` dans `allowed_actions`) est un lien « Reprendre le brouillon » vers `/demandes/nouvelle?brouillon={id}` ; toute autre ligne ouvre son suivi (R03).
- **Mise à jour automatique** (2026-12-10) : la copie rendue par le serveur remplace le cache de l'appareil dès qu'elle est plus récente (une demande supprimée ou dont le statut a changé ne réapparaît plus au retour sur la liste) ; une demande supprimée (brouillon depuis la liste, ou demande depuis R03) est retirée aussitôt de toutes les pages en cache ; tant qu'une demande est en recherche (`SUBMITTED`), la liste est relue toutes les 10 s (page visible).
- **Non fait** : filtres urgence, établissement, équipement et date.
- **Données** : `GET /v1/organizations/{org}/service-requests` (filtres : statut, urgence, établissement, équipement, date de création ; paginé).
- **Affiche** : équipement, établissement, urgence, statut (brouillon, envoyée, technicien trouvé, en cours, sans technicien, annulée), date ; pastille quand une décision est attendue (relance plus chère proposée, devis à choisir).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Nouvelle demande | permission `request.create` | lien | `/demandes/nouvelle` |
| (clic sur une ligne) | toujours | lien | `/demandes/{id}` |

### R02 `/demandes/nouvelle` : nouvelle demande (F13 A et B)
- **Équipements et pannes raccourcis (2026-12-24, demande du propriétaire)** : quatre équipements au départ, « Les plus souvent en demande » (`GET …/equipment?sort=MOST_REQUESTED`), plus celui déjà choisi s'il n'en fait pas partie. Une recherche toujours dépliée, « Rechercher ou ajouter » (sans casse ni accents, par mots), donne six résultats au plus sous « Vos équipements », puis « Nouvel équipement » : types du catalogue (chaud ou froid déjà rempli) ou « Ajouter « … » » avec le texte saisi. Entrée choisit le seul résultat et n'envoie jamais le formulaire. « Nouvel équipement » reste aussi accessible sans chercher (permission `equipment.manage`). La recherche porte sur les 500 équipements les plus demandés. Pannes fréquentes : trois, les autres sous « Autres pannes ». Remplace le champ de recherche de l'audit ci-dessous.
- **Audit mobile (2026-12-18)** : équipements en lignes compactes (nom et précision sur une ligne) ; au-delà de 6, champ « Rechercher un équipement » qui filtre la liste (l'équipement choisi reste visible) ; choix sélectionné plus net (filet double et fond teinté, `components/ui/choice-card.tsx`) ; **frais de déplacement placés juste au-dessus du bouton d'envoi** ; « Ajouter des photos » à bordure pleine. Une description ne commence plus par « . » quand on ajoute une panne fréquente à un texte fait seulement de ponctuation.
- **Statut** : faite (`apps/web/app/(restaurateur)/demandes/nouvelle/`, actions `lib/customer/new-request-actions.ts`). Formulaire court, une seule page, le plus de choix possible préremplis :
  - **établissement** : masqué s'il n'y en a qu'un ; sinon celui de `?equipement=`, ou l'établissement courant (`espaces.md`), modifiable ;
  - **équipement** : celui de `?equipement=`, ou le seul de l'établissement ; « Un autre équipement » ouvre l'**ajout express** (nom, avec suggestions du catalogue, et Chaud / Froid). L'ajout express crée la fiche (`POST /v1/libraries/{id}/equipment`) dans la première bibliothèque de l'établissement, ou dans une bibliothèque « Cuisine » créée si besoin (`POST /v1/establishments/{id}/libraries`). Un type du catalogue qui exige des caractéristiques est enregistré comme type saisi. Il faut `equipment.manage` (et `library.manage` s'il n'y a aucune bibliothèque) ; sans ce droit et sans équipement, un message renvoie vers un responsable ;
  - **panne** : boutons de pannes fréquentes (selon Chaud / Froid) qui complètent la description ;
  - **urgence** : « Normale » cochée par défaut (choix du propriétaire, 2026-12-06) ; « Planifiée » propose le lendemain 9 h (heure de Paris) ; les frais de déplacement de l'établissement et de l'urgence sont affichés et relus à chaque changement ;
  - **photos** facultatives (10 au plus, 10 Mo chacune).
- **Envoi** : brouillon (`POST`, ou `PATCH` s'il existe déjà après un échec), photos une par une (limite de taille des actions serveur), puis **écran de recherche** (2026-12-10) : dès « Envoyer la demande », un écran plein (`role="dialog"`, radar partagé avec R03 : `components/customer/search-radar.tsx`) annonce « Les techniciens qualifiés autour de {établissement} sont prévenus ». En réalité, la demande reste en brouillon **10 s** : pendant ce délai, seul « Annuler la demande » (focus initial) est proposé ; il disparaît à l'envoi réel (`submit`), puis le suivi R03 s'ouvre (`router.replace`) et le formulaire repart vierge au retour. Annuler ne supprime rien : la demande reste en brouillon, modifiable (« Envoi annulé »), à renvoyer ou à reprendre depuis R01. **Quitter pendant le délai envoie tout de suite** (l'écran a dit que c'était parti) : autre page de l'application, onglet fermé, retour arrière ou application en arrière-plan déclenchent `POST /bff/demandes/{id}/envoi` (`fetch` avec `keepalive`, même clé d'idempotence que l'envoi normal, donc jamais d'envoi double). Hors ligne à ce moment, l'envoi échoue sans bruit et la demande reste en brouillon dans R01. Après un échec, un nouvel essai ne recrée ni l'équipement, ni le brouillon, ni les photos déjà envoyées. Messages d'erreur de l'API affichés tels quels (par exemple « Une demande est déjà en cours pour cet équipement »).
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

### R03 `/demandes/{id}` : suivi d'une demande (F13, F14, F15, F16, F22) — lien des notifications
- **Suivi raccourci (2026-12-18, audit mobile)** : seules les **3 dernières étapes** sont affichées ; les précédentes se déplient par « Voir tout (N étapes précédentes) ».
- **Fiche du technicien (2026-12-18, demande du propriétaire)** : avec un technicien, l'avatar de l'en-tête (photo de profil ou initiales) est un bouton « Voir la fiche de Prénom N. » qui ouvre une demi-page (feuille du bas sur mobile, fenêtre sur ordinateur ; `technician-sheet.tsx`, `GET /v1/service-requests/{id}/technician`) : note et nombre d'avis, « Part de {ville} ({code postal}), à N km de l'établissement » (jamais l'adresse), moyennes ponctualité et compétence, bouton « Ajouter aux favoris » / « Favori » (`technician.favorite`, en ligne), 20 derniers avis de tous ses clients sans leur nom (étoiles, commentaire, date). Photo servie par `GET /bff/techniciens/{id}/photo` (lien temporaire). Le bloc d'avis du restaurateur porte l'ancre `#avis` (bouton « Noter » de R01).
Page centrale du restaurateur : elle suit la demande de l'envoi jusqu'au choix du devis. Les blocs s'affichent selon l'avancement.
- **Mise en page compacte (2026-12-09, demande du propriétaire, inspirée d'une fiche de course)** : remplace l'« ordre à l'écran » ci-dessous.
  - **En-tête** : équipement en petit, titre « Intervention avec Prénom N. » (ou « Recherche d'un technicien »), avatar du technicien à droite (initiales tant qu'il n'y a pas de photo de profil) ; établissement et urgence, date d'envoi, **frais de déplacement** en gros.
  - **Pilules** : statut coloré selon la phase (En recherche, Technicien trouvé, En route, En intervention, Clôturée ; Annulée, Aucun technicien, Brouillon), lien vers le suivi ; **Diagnostic** et **Devis**, grisés tant que le technicien ne les a pas envoyés, qui ouvrent un panneau (feuille du bas sur mobile) ; « Devis à décider » en cuivre avec le temps restant ; **Compte rendu** de l'intervention quand elle a commencé.
  - **Cartes** : seulement la relance plus chère et le code de démarrage (ils attendent la personne).
  - **Suivi** en lignes, puis la ligne **Messages** avec une pastille cuivre du nombre de non lus (2026-12-10), qui ouvre la messagerie en plein écran (ouverte directement par le lien `#conversation` des notifications ; un message n'est lu que messagerie ouverte) et **Détails de la demande** (description, photos, auteur) qui se déplie. Brouillon : « Modifier » et les actions de R02 sous la liste ; annulation en bas.
- **Statut** : faite (`apps/web/app/(restaurateur)/demandes/[id]/`, actions `lib/customer/request-actions.ts`, types du devis communs avec T13 dans `lib/quote.ts`).
  - **Suivi (2026-12-08)** : premier bloc sous le statut, fil des étapes passées et de l'étape en cours (`components/ui/trace.tsx`, étapes construites par `lib/customer/request-timeline.ts` à partir de la fiche, de l'historique des statuts, du diagnostic, du devis et de l'intervention ; rien n'est déduit hors de ces champs). Une ligne par étape : icône (fait : coche ; en cours : roue qui tourne ; votre décision attendue : cuivre ; aucun technicien : rouge ; annulée : grisée), titre, date et heure (sous le titre sur mobile). Une étape qui a des précisions (envoyée par, frais, technicien, constat, motif) se déplie ; celle qui attend une décision est dépliée d'office. Les lignes apparaissent l'une après l'autre à l'ouverture. Il remplace l'ancien « Historique » en bas de page et l'« Historique du devis ».
  - **Prix final (2026-12-10)** : demande clôturée : en tête, « Prix final » (`GET /v1/service-requests/{id}/final-price`, calculé par l'API) à la place du déplacement, avec le détail « Réparation … TTC + déplacement … », ou « Déplacement seul : aucune réparation réalisée » ; lecture impossible : le déplacement reste affiché.
  - **Ordre à l'écran** : titre (équipement), établissement et urgence, statut, suivi ; puis les blocs vivants (relance plus chère, technicien, diagnostic, devis) **avant** le résumé de la demande, pour que la décision attendue soit en haut sur téléphone ; historique replié en bas.
  - **Statut** : libellés de R01, plus `IN_PROGRESS` « Technicien sur place ». Recherche (2026-12-10) : écran d'attente sous l'en-tête (`search-radar.tsx`), tant que la demande est diffusée et qu'aucune hausse des frais n'attend de décision : radar dont les ondes cuivre partent du lieu de la demande (seul mouvement de la page, ondes masquées si `prefers-reduced-motion`), « Les techniciens qualifiés autour de {établissement} sont prévenus », barre de progression de la vague en cours (« Recherche en cours · N min », remplie jusqu'à la fin de la vague, `components/customer/search-progress.tsx` ; pas de compte à rebours ni d'heure de fin, 2026-12-10), mention de la recherche élargie après une hausse des frais. Pas de position de technicien inventée sur le radar. **Suivi automatique** (2026-12-10) : le navigateur lit une empreinte courte de l'état (`GET /bff/demandes/{id}/etat`, calculée par l'API : statut, actions permises, hausse, technicien, départ, arrivée, vague, diagnostic, devis, intervention) toutes les 4 s pendant la recherche, toutes les 10 s quand un départ, une arrivée ou un devis est attendu, puis de 10 à 30 s quand rien n'est imminent (2026-12-25, ADR 0027) ; la même lecture donne la pastille des messages non lus, seule suivie après la clôture ; jamais pour un brouillon ou une demande annulée ; avec le temps réel (ADR 0027), relue dès qu'un changement est annoncé ; page visible et en ligne seulement, et aussitôt au retour sur l'onglet ou sur l'application. La page n'est relue que si l'empreinte change. Rien n'est dit au client ; quand un technicien accepte, elle bascule d'elle-même et un message « Technicien trouvé » s'affiche (« Aucun technicien disponible » si la recherche s'arrête). Annulée : date et motif.
  - **Devis** : à planifier sans créneau (« tout de suite » proposé, le restaurateur préfère planifier) : « En attente des créneaux du technicien », avec l'heure limite et ce qui se passe ensuite ; le restaurateur peut proposer son créneau ou refuser, et la pilule reste « Devis », sans compte à rebours ni « à décider » (2026-12-25). Statut vu par le restaurateur (« À décider », « À planifier »…), échéance et temps restant (`decision_deadline`, puis `scheduling_deadline`) ; à zéro, la page est relue. Total « Réparation immédiate » seulement quand ce choix est possible (ou déjà fait). Chaque choix passe par une confirmation courte qui montre le montant engagé ; refuser rappelle le déplacement dû. « Réparer maintenant » envoie une clé `Idempotency-Key` (la même à chaque nouvel essai).
  - **Brouillon** : « Modifier » mène au formulaire de R02 (`?brouillon=`) ; « Envoyer » et « Ajouter une photo » réutilisent les actions de R02.
  - **Hors ligne** (ADR 0013) : toutes les décisions se confirment en ligne ; boutons inactifs et « Connexion nécessaire pour … ». La page n'est pas gardée dans le cache client (écart : lisible hors ligne seulement si elle est déjà ouverte).
  - **Code de démarrage (F14, F16, 2026-12-09)** : dans le bloc « Technicien », dès l'acceptation (`GET /v1/service-requests/{id}/start-code`, lu en parallèle de la page) : 4 chiffres en gros, avec leur usage (« à son arrivée » : valider l'arrivée sans attendre ; « au rendez-vous » : démarrer l'intervention planifiée) et la durée de présence qui le remplace (`presence_minutes`). Bloqué après 5 erreurs : message rouge, bloc mis en avant, « Nouveau code » en cuivre ; sinon « Nouveau code » en contour (`POST …/start-code/renew`, confirmé en ligne). Lecture impossible : « Code de démarrage indisponible pour le moment ». Le code n'est plus affiché sous le créneau du devis.
  - **Intervention (F16, 2026-12-08)** : Intervention démarrée ou terminée : bloc « Intervention » en tête (`GET /v1/service-requests/{id}/intervention`) : début ou fin, équipement remis en service, travaux, remarque, pièces remplacées, photos avant / après (`/bff/demandes/{id}/photos/{photoId}`). Statut `COMPLETED` « Terminée », aussi en filtre de R01 (« Terminées »). Pas de validation du restaurateur.
  - **Messages (F22, 2026-12-09)** : bloc « Messages » après le devis, avant le résumé de la demande (les décisions restent en haut sur téléphone ; ancre `#conversation`, lien des notifications `message.created`), dès qu'un technicien est affecté. Lecture impossible : « Messages indisponibles pour le moment » et « Réessayer » (relecture de la page). Bulles : les messages de l'équipe cliente à droite (encre), ceux du technicien à gauche (gris), prénom et heure, « Vous » pour les siens ; photo en miniature, ouverte dans un nouvel onglet (`/bff/demandes/{id}/messages/{messageId}`). Saisie (2 000 caractères, compteur à partir de 1 800 ; Ctrl ou Cmd + Entrée envoie), bouton « Photo » (une image, 10 Mo), « Envoyer ». Envoi confirmé en ligne (action `lib/customer/message-actions.ts`) : « Envoi… », puis « Non envoyé » avec Réessayer (même clé) ou Supprimer ; hors ligne, « Envoyer » inactif. Conversation relue toutes les 5 secondes (`GET /bff/demandes/{id}/messages`) tant que la page est visible. Demande clôturée : « Conversation terminée : les messages restent consultables. », sans zone de saisie. Composant commun avec T13 : `components/messages/conversation.tsx`.
  - Photos et documents : vignettes ouvertes dans le lecteur de médias (`pages-communes.md`, « Composants communs ») ; fichier relayé par `GET /bff/demandes/{id}/pieces/{pieceId}`. Demande inconnue ou d'une autre organisation : « Page introuvable ». API injoignable : « Service indisponible » (`app/(restaurateur)/error.tsx`).
- **Données** : `GET /v1/service-requests/{id}` (avec `allowed_actions`, `dispatch`, `price_increase`, `assignment`), `GET /v1/service-requests/{id}/status-history`, `GET /v1/service-requests/{id}/diagnosis` (404 tant qu'il n'existe pas), `GET /v1/service-requests/{id}/quote` (idem, avec ses propres `allowed_actions`).
- **Blocs** :
  1. **Résumé** : équipement, établissement, urgence, description, photos (téléchargement par `GET /v1/service-requests/{id}/attachments/{attachmentId}/download`), frais de déplacement.
  2. **Recherche d'un technicien** (`SUBMITTED`) : vague en cours et heure de fin ; jamais la liste des techniciens sollicités.
  3. **Relance plus chère** (urgence sans réponse, `price_increase.status = PROPOSED`) : nouveaux frais proposés.
  4. **Technicien** (`ASSIGNED`, `IN_PROGRESS`) : prénom et initiale, « en route », « arrivé » (`assignment.travel_started_at`, `assignment.arrived_at`). En route (R24, 2026-12-15) : « Arrivée prévue vers HH:MM » (`assignment.expected_arrival_at`) ; heure dépassée (`cancel` permis sur `ASSIGNED`) : « Le technicien est en retard… vous pouvez annuler sans frais » en cuivre, et la confirmation d'annulation le rappelle. Après un désistement, la demande revient d'elle-même à l'écran de recherche (suivi automatique).
  5. **Diagnostic** : cause identifiée ou non, constat.
  6. **Devis** : lignes, totaux HT, TVA, TTC, frais de déplacement, total si réparation immédiate, créneaux proposés, **compte à rebours** jusqu'à `decision_deadline` (puis `scheduling_deadline`) ; l'historique du devis est dans le suivi.
  7. **Suivi** (en tête de page) : étapes de la demande, voir plus haut.

| Bouton | Affiché si (`allowed_actions`) | Action | Ensuite |
|---|---|---|---|
| Modifier | `update` (brouillon) | formulaire de R02 ; `PATCH /v1/service-requests/{id}` | page rechargée |
| Ajouter une photo | `add_attachment` | `POST /v1/service-requests/{id}/attachments` | vignette ajoutée |
| Envoyer la demande | `submit` | `POST /v1/service-requests/{id}/submit` | bloc « recherche » |
| Annuler la demande | `cancel` (et pas `delete`) ; sur `ASSIGNED`, seulement technicien en retard (R24), « sans frais » | confirmation avec motif facultatif ; `POST /v1/service-requests/{id}/cancel` | statut « annulée » |
| Relancer la recherche ({nouveaux frais}) | `relaunch` (`NO_TECHNICIAN`) | bloc « Aucun technicien disponible » ; frais du moment lus par `GET /v1/establishments/{id}/travel-fee-estimate` ; `POST /v1/service-requests/{id}/relaunch` (clé `Idempotency-Key`), en ligne seulement ; bouton en contour quand une hausse est aussi proposée | « Recherche relancée », écran de recherche |
| Supprimer le brouillon / la demande | `delete` (`DRAFT`, `NO_TECHNICIAN`), remplace « Annuler » | confirmation en deux temps ; `DELETE /v1/service-requests/{id}` | « Demande supprimée », retour à `/demandes` |
| Accepter la hausse | `accept_price_increase` | `POST /v1/service-requests/{id}/price-increase/accept` | nouveaux frais, recherche relancée |
| Garder le prix actuel | `decline_price_increase` | `POST /v1/service-requests/{id}/price-increase/decline` | la recherche continue |
| Réparer maintenant | devis : `accept` | confirmation montrant le total avec déplacement ; `POST /v1/quotes/{id}/accept` | devis accepté, le technicien poursuit |
| Planifier la réparation | devis : `schedule` | confirmation (déplacement facturé à part) ; `POST /v1/quotes/{id}/schedule` | choix d'un créneau dans les 48 h |
| Choisir ce créneau (par créneau) | devis : `choose_slot` | `POST /v1/quotes/{id}/choose-slot` (`slot_id`) | devis planifié, créneau affiché |
| Proposer un créneau | devis : `propose_slot` (à planifier, avec ou sans créneaux du technicien) | jour et heures ; `POST /v1/quotes/{id}/propose-slot` | créneau en attente de la réponse du technicien, modifiable |
| Refuser le devis | devis : `refuse` | confirmation avec motif facultatif ; `POST /v1/quotes/{id}/refuse` | devis refusé ; déplacement dû |
| ~~Rouvrir le devis~~ | retiré le 2026-12-15 (R22) | — | un devis expiré clôt la demande pour de bon |

Le compte à rebours arrivé à zéro recharge la page : l'API applique le délai à la lecture (« à planifier », puis « expiré »).
Prévu : messagerie avec le technicien (F22), suivi de l'intervention et validation (F16), paiement (F17), avis (F23).

## Équipements

- **Avis** (F23, 2026-12-10) : demande clôturée avec un technicien → bloc « Notez l'intervention » sous l'en-tête : ponctualité et efficacité/compétence en étoiles (boutons radio, flèches au clavier), commentaire facultatif, « Envoyer mon avis » (confirmé en ligne, `POST /v1/service-requests/{id}/review`). Note manquante : message sous les étoiles. Une fois donné : « Votre avis » (étoiles, commentaire, prénom de l'auteur et date), sans modification possible. **2026-12-10 (R26)** : le bloc n'apparaît qu'au créateur de la demande (`allowed_actions`), avec l'échéance « Vous pouvez noter jusqu'au … » (une semaine après la clôture) ; un commentaire masqué par l'administration devient « Commentaire masqué par l'administration. » La messagerie reste ouverte après la clôture (F22).

### R10 `/equipements` : parc d'équipements (F08)
- **Statut** : faite (`apps/web/app/(restaurateur)/equipements/`, actions `lib/customer/equipment-actions.ts`), permission `equipment.read` (sinon une phrase explique qu'il faut demander ce droit).
  - **Un seul établissement à la fois** (demande du propriétaire, 2026-12-23) : celui sur lequel la personne est placée (`espaces.md`, « Établissement courant ») ; son nom est rappelé sous le titre s'il y en a plusieurs. Un lien vers une bibliothèque d'un autre établissement propose « Passer sur … », sans changer de lui-même.
  - **Filtres** : bibliothèque de cet établissement (`?bibliotheque=`, boutons affichés s'il y en a plusieurs), « Afficher les archivés » (`?archives=1`, API `include_archived` ; lien discret à côté de la recherche depuis le 2026-12-18, plus un bouton pleine largeur), recherche à la saisie (300 ms, API `q`). 50 équipements par page, du plus récent au plus ancien.
  - **Ligne** : nom, puis une seule ligne de précisions (Chaud / Froid, marque, modèle, emplacement, bibliothèque), tronquée ; « Archivé » dans la vue des archivés. Depuis le 2026-12-18 (audit mobile), **plus de bouton « Archiver » sur chaque ligne** : l'archivage se fait depuis la fiche (R12) ; « Restaurer » reste dans la vue des archivés.
  - **Archiver** (`allowed_actions` contient `archive` et permission `equipment.manage`) : sans confirmation, la ligne disparaît tout de suite et un toast propose « Annuler » pendant 10 s (retiré de la file s'il n'est pas parti, sinon restauration mise en file). Un équipement déjà archivé côté serveur compte comme un succès. La confirmation reste prévue sur la fiche (R12).
  - **Restaurer** (vue des archivés, `restore`) : même fonctionnement, « Annuler » archive à nouveau.
  - Après un ajout : `?ajoutes=n` affiche « Équipement ajouté » ou « n équipements ajoutés ».
- **Hors ligne** (ADR 0013) : premier affichage rendu par le serveur, puis liste dans le cache client (`GET /bff/equipements`, clé `equipment`) ; une recherche jamais faite cherche dans la première page gardée sur l'appareil (nom, marque, modèle, n° de série). Archiver, restaurer et ajouter sont des actions **en file** ; les ajouts en attente apparaissent en tête, « En attente d'envoi ».
- Une ligne ouvre la fiche (R12) ; le bouton Archiver / Restaurer reste à part.
- **Non fait** : filtres catégorie, type, marque, classe, garantie ; actions groupées.
- **Données** : `GET /v1/organizations/{org}/equipment` (recherche `q`, filtres : établissement, bibliothèque, catégorie, type, marque, classe chaud / froid, garantie, archivés), `GET /v1/organizations/{org}/libraries`.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Ajouter un équipement | permission `equipment.manage` | lien (avec la bibliothèque filtrée) | `/equipements/nouveau` |
| Archiver (par ligne) | `archive` | en file : `POST /v1/equipment/{id}/archive` | ligne retirée, toast « Annuler » |
| Restaurer (par ligne, archivés) | `restore` | en file : `POST /v1/equipment/{id}/restore` | ligne active, toast « Annuler » |
| (clic sur une ligne) | toujours | lien | `/equipements/{id}` |

### R11 `/equipements/nouveau` : ajout (F07, F08)
- **Statut** : faite (`apps/web/app/(restaurateur)/equipements/nouveau/`), permission `equipment.manage`. Le plus de choix possible préremplis :
  - **plaque signalétique** (F32) : première étape, « Photographier la plaque » ou « Continuer sans plaque » ; lue pendant la saisie, elle remplit les champs vides (« Lu sur la plaque, à vérifier ») et propose sa valeur sous un champ déjà rempli ; jointe à la fiche (document `SERIAL_PLATE`), aussi par la file hors ligne ;
  - **établissement** : l'établissement courant, rappelé s'il y en a plusieurs (pour un autre, en changer depuis le profil) ; **bibliothèque** : masquée s'il n'y en a qu'une ; celle de `?bibliotheque=`, sinon la première. Un établissement sans bibliothèque en reçoit une, « Cuisine » (droit `library.manage` ; sans ce droit, l'ajout est bloqué avec une explication) ;
  - **type** : suggestions du catalogue à la saisie (un nom identique à un type du catalogue le choisit) ; sinon type saisi librement avec Chaud / Froid ;
  - **caractéristiques** du type (`GET /bff/catalogue/types/{id}`, gardées dans le cache client) : les obligatoires sous le type, les facultatives dans « Plus de détails » ; texte, nombre, oui / non ou liste selon le type ;
  - **quantité** de 1 à 20 (bouton « Ajouter (n) ») : appareils identiques, sans numéro de série (à compléter ensuite sur chaque fiche) ;
  - **photo** (facultative, quantité 1, demande du propriétaire du 2026-12-23) : compressée au choix, retirée par une croix, jointe à la fiche (document `PHOTO`) juste après l'ajout. Hors ligne, elle attend dans la file avec l'équipement. Refusée par l'API : l'équipement reste ajouté et un message invite à la joindre depuis sa fiche. Plusieurs appareils : photos à ajouter sur chaque fiche ;
  - **« Plus de détails »** (replié) : marque (suggestions `GET /bff/catalogue/marques`, en ligne seulement ; sinon marque saisie librement), modèle, n° de série (quantité 1), puissance, emplacement, nom.
- Les refus de l'API s'affichent sous le champ concerné (caractéristiques comprises).
- **Hors ligne ou service indisponible** : l'ajout est mis en file avec sa clé `Idempotency-Key` et envoyé au retour du réseau ; hors ligne, le formulaire est vidé pour ajouter le suivant (« En attente d'envoi : … »), car la liste n'est pas garantie lisible hors ligne par une navigation interne. Un type dont les caractéristiques ne sont pas connues sur l'appareil ne peut pas être ajouté hors ligne (message sous le type).
- **Écart** : un ajout simple revient à `/equipements` et non à la fiche : hors ligne, l'équipement n'a pas encore d'identifiant.
- **Données** : bibliothèques (`GET /v1/organizations/{org}/libraries`), établissements, catalogue (`GET /v1/catalog/equipment-types`, `GET /v1/catalog/equipment-types/{id}` pour les caractéristiques, `GET /v1/catalog/brands` pour les suggestions de marque).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Ajouter | quantité 1 | `POST /v1/libraries/{id}/equipment` (en file hors ligne) | `/equipements?ajoutes=1` |
| Ajouter (n) | quantité > 1 | `POST /v1/libraries/{id}/equipment/batch` (en file hors ligne) | `/equipements` filtré sur la bibliothèque |
| Annuler | toujours | lien | `/equipements` |

### R12 `/equipements/{id}` : fiche d'un équipement (F08, F09)
- **Statut** : faite (`apps/web/app/(restaurateur)/equipements/[id]/`, actions `lib/customer/equipment-detail-actions.ts`), permission `equipment.read` (sinon « Page introuvable »).
  - **En-tête** : nom, établissement · bibliothèque · Chaud / Froid, « Archivé » ; « Demander une intervention » en bouton principal ; « Déplacer » (choix de la bibliothèque, préfixée de l'établissement s'il y en a plusieurs) et « Archiver » (confirmation).
  - **Onglets par adresse** (`?onglet=documents|historique|journal`, « Infos » par défaut) : chaque onglet ne lit que ses données. Infos : lignes non vides seulement (type, marque, modèle, n° de série, emplacement, achat, garantie, puissance, caractéristiques avec leur libellé du catalogue), description ; « Modifier » ouvre nom, marque, modèle, n° de série, puissance, emplacement, description ; « Scanner la plaque » (F32) ouvre le même formulaire, rempli ou complété par la lecture, enregistrés avec la `version` lue (fiche changée entre-temps : 409, page relue, « Refaites la modification »).
  - **Documents** : titre ou nom du fichier, type, date ; « Retirer » ; ajout d'un fichier à la fois (type obligatoire, titre facultatif, clé `Idempotency-Key`), bouton « Choisir un fichier » en français (champ natif masqué). Ouverture dans le lecteur de médias, fichier relayé par `GET /bff/equipements/{id}/documents/{documentId}`.
  - **Historique** : frise du plus récent au plus ancien, « Vérifié » pour les entrées de la plateforme ; déclarer (type, date facultative, description) ; « Retirer » avec motif obligatoire, l'entrée reste barrée avec son motif.
  - **Journal** : événements de l'API (ajouté, modifié, déplacé, archivé…), date et heure.
  - **Hors ligne** (ADR 0013) : archiver et restaurer partent dans la file des équipements (comme R10), retour à la liste ; **écart** : modifier, déplacer, documents et historique se font en ligne seulement (boutons inactifs, « Connexion nécessaire pour … »), et la fiche n'est pas gardée dans le cache client.
  - **Non fait** : modification du type, de l'achat et de la garantie (formulaire de R11 à réutiliser).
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
- **Statut** : faite (`apps/web/app/(restaurateur)/etablissements/`), ouverte depuis le menu du profil ; permission `establishment.read` (sinon une phrase). Ligne : nom, adresse, « Archivé » ; elle ouvre la fiche (R21). « Afficher les archivés » (`?archives=1`). Liste vide : « Aucun établissement. »
- **Données** : `GET /v1/organizations/{org}/establishments` (`include_archived`).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Ajouter un établissement | permission `establishment.create` | lien | `/etablissements/nouveau` |

### R21 `/etablissements/nouveau` et `/etablissements/{id}` : création et fiche (F04, F08)
- **Statut** : faite (`apps/web/app/(restaurateur)/etablissements/`, actions `lib/customer/establishment-actions.ts`).
  - **Formulaire commun** (création et fiche) : nom ; **type de lieu** (liste, obligatoire à la création, 2026-12-10) ; adresse (numéro et rue avec suggestions, complément, code postal, ville ; 2026-12-18, ADR 0017 : choisir une adresse proposée remplit la rue, le code postal et la ville, champ `components/ui/address-field.tsx`) ; sur place (contact, téléphone, consignes d'accès, avec des exemples dans l'aide : accueil, étage, dark kitchen ; « Visibles par le technicien une fois la demande acceptée. »). Refus de l'API sous les champs (adresse introuvable…). Création : `/etablissements/{id}` ensuite. Sans `establishment.update`, ou établissement archivé : champs en lecture seule, sans bouton.
  - **Photo pour trouver le lieu (2026-12-18)** : bloc après le formulaire (fiche seulement ; affiché avec `establishment.update` ou si une photo existe). Sans photo : phrase d'aide et « Ajouter une photo » ; avec photo : miniature (ouverte dans un nouvel onglet, `/bff/etablissements/{id}/photo-acces`), « Remplacer la photo », « Retirer la photo ». Une image seulement ; en ligne seulement (actions `setEstablishmentAccessPhoto`, `removeEstablishmentAccessPhoto`).
  - **Bibliothèques** : liste (lien vers les équipements de la bibliothèque, R10 filtrée), « Renommer » en ligne, « Ajouter une bibliothèque » (clé `Idempotency-Key`) ; permission `library.manage`.
  - **Archiver l'établissement** : confirmation, puis retour à la liste ; message de l'API s'il refuse.
  - **Hors ligne** : **écart** à l'ADR 0013, tout se fait en ligne (l'adresse est localisée par l'API à chaque enregistrement) ; boutons inactifs et « Connexion nécessaire pour … ».
  - **Accès** (avec `organization.manage_members`, établissement non archivé) : une case par membre (nom, rôle), cochée s'il a accès ; « Enregistrer les accès » envoie la liste complète (2026-12-08). Un membre avec `establishment.access_all` voit l'établissement même sans case cochée.
- **Données** : `GET /v1/establishments/{id}`, `GET /v1/establishments/{id}/libraries`, `GET /v1/organizations/{org}/members` et `GET /v1/establishments/{id}/members` (pour les accès).
- **Champs** : nom, adresse, contact sur place, téléphone, consignes d'accès (montrées au technicien après acceptation).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Créer | création, permission `establishment.create` | `POST /v1/organizations/{org}/establishments` | fiche de l'établissement |
| Enregistrer | permission `establishment.update` | `PATCH /v1/establishments/{id}` | confirmation (l'adresse est relocalisée) |
| Archiver | permission `establishment.update` | confirmation ; `POST /v1/establishments/{id}/archive` | liste |
| Ajouter une bibliothèque | permission `library.manage` | `POST /v1/establishments/{id}/libraries` | bibliothèque listée |
| Renommer (par bibliothèque) | permission `library.manage` | `PATCH /v1/libraries/{id}` | confirmation |
| Gérer les accès | permission `organization.manage_members` | choix des membres ; `PUT /v1/establishments/{id}/members` | confirmation |
| Ajouter / Remplacer la photo | permission `establishment.update` | choix d'une image ; `PUT /v1/establishments/{id}/access-photo` | « Photo ajoutée » / « Photo remplacée » |
| Retirer la photo | permission `establishment.update`, photo présente | `DELETE /v1/establishments/{id}/access-photo` | « Photo retirée » |

## Organisation

### R30 `/organisation` : informations et membres (F04, F08)

- **Techniciens favoris (2026-12-18)** : section « Techniciens favoris » (`GET /v1/organizations/{org}/favorite-technicians`) : photo ou initiales, nom (« Prénom N. »), note et nombre d'avis, ville de départ ; « Retirer » (permission `technician.favorite`, en ligne). Vide : phrase qui explique comment en ajouter et lien « Voir mes demandes ». Les favoris compétents et en ligne sont prévenus dès la première vague des demandes (F14).
- **Données** : `GET /v1/organizations/{org}`, `GET /v1/organizations/{org}/members`, `GET /v1/organizations/{org}/invitations`, `GET /v1/organizations/{org}/members/{userId}/permissions`.
- **Statut** : faite (`apps/web/app/(restaurateur)/organisation/`, actions `lib/customer/organization-actions.ts`), ouverte depuis le menu du profil ; permission `organization.read` (sinon une phrase).
  - **Informations** : raison sociale, nom commercial, SIRET (le champ ne garde que les chiffres, 14 au plus, espaces d'un copier-coller retirés ; `lib/siret.ts`, comme aux inscriptions), adresse. En lecture seule sans `organization.update`. Erreurs de l'API sous le champ concerné.
  - **Membres** : lignes nom, rôle, adresse e-mail, « (vous) » pour soi. « Gérer » (pas sur soi, avec `organization.manage_members`) ouvre le rôle (« Changer »), les droits en plus (cases des permissions délégables, lues membre par membre ; absentes si le rôle n'en a pas) et « Retirer de l'organisation » avec confirmation.
  - **Invitations en attente** (avec `organization.manage_members`) : adresse, rôle, date d'expiration. « Inviter un membre » ouvre l'adresse e-mail et le rôle.
  - Tout est confirmé en ligne (droits d'une autre personne, e-mail à l'invité) : boutons désactivés hors ligne avec « Connexion nécessaire pour … ». Écarts : pas d'annulation d'une invitation ni de transfert de propriété (pas de route dans l'API) ; au-delà de 100 membres, seuls les 100 premiers sont listés.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer (informations) | permission `organization.update` | `PATCH /v1/organizations/{org}` | confirmation |
| Inviter un membre | permission `organization.manage_members` | adresse e-mail et rôle ; `POST /v1/organizations/{org}/invitations` | invitation listée |
| Changer le rôle (par membre) | `organization.manage_members` | `PATCH /v1/organizations/{org}/members/{userId}` | confirmation |
| Retirer (par membre) | `organization.manage_members`, pas soi-même | confirmation ; `POST /v1/organizations/{org}/members/{userId}/revoke` | membre retiré |
| Droits délégués (par membre) | `organization.manage_members` | cases des permissions délégables ; `PUT /v1/organizations/{org}/members/{userId}/permissions` | confirmation |

### R40 `/finances` : finances (F17)
- **Statut** : faite (2026-12-17), avant le paiement. Montants **engagés** du mois (heure de Paris) : déplacement dû dès l'arrivée validée, devis accepté (immédiat ou créneau choisi), version en vigueur ; chaque ligne est « à prélever ».
- Mois précédent / suivant ; total TTC et écart avec le mois précédent ; déplacements, réparations TTC, HT et TVA (la TVA du déplacement n'est pas détaillée : règle à préciser) ; par établissement ; par équipement ; **trois onglets** (2026-12-18) : « Résumé » (totaux, camembert de la répartition par nature : déplacements, pièces, main-d'œuvre, autres, part TTC d'un devis au prorata du HT de ses lignes ; par établissement et par équipement : les 5 premiers, le reste en « Autres (n) »), « Opérations » (lues seulement à l'ouverture de l'onglet, 20 par page côté API, « Afficher plus » ; export CSV produit par l'API au clic ; vers R03), « Historique » (mois du plus récent au plus ancien, chargés seulement à l'ouverture de l'onglet, 6 par 6 avec « Mois précédents », jamais avant le premier mois d'activité ; toucher un mois l'ouvre dans « Résumé ») ; export CSV (« ; », virgule décimale). Rubrique « Finances » de la navigation. Lisible hors ligne pour les mois déjà ouverts.
