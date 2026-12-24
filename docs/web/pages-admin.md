# Espace administration

Utilisateurs ayant au moins une permission **plateforme** (`GET /v1/me/permissions` → `platform`), second facteur vérifié pour la session (`espaces.md`). Adresses sous `/admin`. `SUPER_ADMIN` a toutes les permissions.
Chaque rubrique n'apparaît dans le menu que si l'utilisateur a sa permission de lecture ; chaque bouton, que s'il a la permission d'action indiquée.
Pages **faites** : A01, A02, A03, l'accès à l'espace, les rubriques Utilisateurs, Organisations, Rôles et Journal A10 à A15 et la rubrique Techniciens A20 à A22 (2026-12-08). Les autres sont **à faire** ; l'API de chaque page est **faite** sauf mention contraire.

## Composition des pages (2026-12-23)
Identité « Le fronton et la touche » (`identite-visuelle.md`). Cette section dit **comment chaque page est composée aujourd'hui**. Plus bas, les mentions de pilules, de cartes par objet, de pastilles cuivre et de rangées de boutons décrivent des versions précédentes : seuls leurs contenus, leurs conditions et leurs appels restent valables.

- **Navigation** : à partir de 1024 px, menu latéral émaillé (Suivi, Comptes, Réglages) qui forme un L avec le fronton ; en dessous, `/admin` est le menu et chaque page a son retour dans le fronton. Remplace la barre « Menu › Rubrique › Page ».
- **A03 Accueil, « À traiter »** : dossiers à instruire, messages de contact ouverts et avis signalés, chacun avec ses premières lignes, selon les permissions. Les trois lectures existaient déjà dans l'API.
- **A04 Indicateurs** : ce qui se passe maintenant dans le fronton, changement de mois, quatre chiffres entre deux filets, puis blocs ouverts ; barres classées d'une seule couleur (`--chart`).
- **Listes** (comptes, organisations, techniciens, journal, avis, contact, catalogue) : registre de lignes à colonnes alignées (`admin/record-list.tsx`), filtres à gauche et recherche à droite.
- **Fiches** : sujet dans le fronton, contenu à gauche, faits et actions sensibles dans la colonne d'appui. Une décision attendue (dossier envoyé ou en cours d'instruction) passe en haut.
- **Catalogue** : types, catégories, marques et caractéristiques sont des onglets d'une même rubrique. **A22** s'intitule « Justificatifs demandés ».
- **A43 Apparence** : la palette d'identifiant `encre` s'affiche « Pétrole ». Chaque palette change la teinte de l'émail et celle de la touche.


**Accès** (codé : `proxy.ts`, `app/admin/layout.tsx`, `app/admin/(console)/layout.tsx`, `lib/admin/`) :
- sans session ou sans rôle plateforme (`GET /v1/me/permissions` → `platform.roles` vide) : la page 404 ordinaire, avec un vrai statut 404, sur toutes les adresses `/admin…` (aucune redirection vers la connexion, rien qui révèle l'administration) ;
- second facteur pas activé → `/admin/securite` ; pas validé pour la session → `/admin/verification?suite=…` (retour seulement vers une adresse `/admin`). Vérifié dans `proxy.ts`, et refait par le layout des pages de console (une page rendue par une redirection d'action serveur, comme après la connexion, ne passe pas par `proxy.ts`). L'API refuse de toute façon ses routes d'administration sans tout cela ;
- **barre de navigation** (2026-12-23, demande du propriétaire ; `components/admin/admin-nav.tsx`) : collée en haut de toutes les pages sauf l'accueil, même au défilement. Bouton rond « Retour » vers la page parente (pas l'historique : il marche aussi sur un lien direct), puis le chemin « Menu › Rubrique › Page ». Une liste retrouve ses filtres et sa page. Le nom d'une rubrique non permise ne s'affiche pas. Elle remplace les liens de retour propres à chaque page ; absente tant que le second facteur n'est pas validé. Rubriques et sous-pages : `lib/admin/sections.ts` (**y déclarer toute nouvelle page**, sinon seul « Menu » s'affiche) ;
- **toute nouvelle rubrique se place sous `app/admin/(console)/`**, sinon elle perd le contrôle du second facteur fait par ce layout ;
- une rubrique réservée à une permission enveloppe son titre et son contenu dans `PlatformGate` (sous un `Suspense`) : un titre laissé dans la partie statique de la page s'afficherait sans la permission ;
- « Mon compte » du menu du profil ouvre `/admin/compte` (P12, page commune), qui mène au second facteur ;
- en ligne seulement : ni cache de pages (le service worker ne couvre pas `/admin`), ni file d'actions ; le secret et la phrase de secours ne vivent que dans l'état de la page ;
- lien « Administration » dans le menu du profil des espaces restaurateur et technicien pour qui a un rôle plateforme ; « Mon espace » dans l'en-tête de l'administration pour qui a aussi une organisation. Un membre de l'équipe sans organisation arrive sur `/admin` après la connexion (au lieu de `/bienvenue`).

## Accès

### A01 `/admin/securite` : activer le second facteur (F06)
- **Statut** : faite (`app/admin/securite/`, actions `lib/admin/mfa-actions.ts`). « Activer » affiche le QR code (calculé côté serveur par la bibliothèque `qrcode`, dessiné en SVG aux couleurs du thème, sombre sur clair dans les deux thèmes), la clé par groupes de 4 et « Ouvrir l'application » (lien `otpauth://`), puis « Code à 6 chiffres » ; la phrase de secours s'affiche ensuite une fois, avec « J'ai noté la phrase ». Déjà activé : « Le second facteur est activé. »
- **Données** : `GET /v1/auth/mfa` (activé ou non, vérifié pour la session).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Activer | non activé | `POST /v1/auth/mfa/setup` : QR code et phrase de secours (affichée **une seule fois**) | saisie du premier code |
| Valider le code | activation en cours | `POST /v1/auth/mfa/verify` | `/admin` |

### A02 `/admin/verification` : code du second facteur (F06)
- **Statut** : faite (`app/admin/verification/`). « Utiliser la phrase de secours » remplace le champ ; après la phrase, retour à A01 pour réactiver.
| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Valider | toujours | code à 6 chiffres ; `POST /v1/auth/mfa/verify` | adresse demandée, ou `/admin` |
| Utiliser la phrase de secours | toujours | `POST /v1/auth/mfa/recover` | nouvelle activation du second facteur |

### A03 `/admin` : accueil
Liens vers les rubriques permises, et compteurs utiles (dossiers techniciens à instruire). Les indicateurs d'activité sont dans la rubrique « Indicateurs » (A04).
- **Statut** : faite (`app/admin/(console)/page.tsx`). Nombre de dossiers `SUBMITTED` (`GET /v1/admin/technician-profiles?status=SUBMITTED&limit=1`, avec `admin:technician.read`) ; rubriques permises, marquées « Bientôt » tant que leur page n'est pas faite.

### A04 `/admin/indicateurs` : indicateurs de la plateforme (F29)
- **Statut** : faite le 2026-12-18 (`app/admin/(console)/indicateurs/page.tsx`), avec `admin:analytics.read`. Premier lien des rubriques de l'accueil.
- **Mois** : dans l'adresse (`?mois=AAAA-MM`). Flèches « Mois précédent » et « Mois suivant », sans aller au-delà du mois en cours ; un mois futur ou mal formé ramène au mois en cours.
- **Présentation** (tableau de bord, refait le 2026-12-19) : titre et sélecteur de mois sur une ligne, puis :
  - **En ce moment**, indépendant du mois : trois tuiles chiffrées. Techniciens en ligne sur les vérifiés, avec une jauge (seul objet cuivre de la page) ; demandes en recherche ; dossiers à instruire, avec le lien « Instruire les dossiers » ;
  - **le mois choisi**, comparé au précédent : quatre tuiles (demandes envoyées, montants engagés, délai d'acceptation, taux de devis acceptés). Chacune porte une pastille neutre d'évolution (flèche ; « +3 », « +4 % », « en hausse », « stable ») et la valeur du mois précédent (« nov. : 5 min »). Les pastilles ne sont ni vertes ni rouges : une hausse n'est pas toujours bonne ;
  - quatre blocs, en deux colonnes sur ordinateur :
    - **Demandes** par statut actuel : une barre par statut, nombre et part du total, puis les urgentes ;
    - **Montants engagés** : barres appariées « ce mois » (encre) et « mois précédent » (gris), avec une légende, pour les déplacements et les réparations TTC ; commission et devis moyen en dessous ;
    - **Délais** médians : mêmes barres appariées, chaque délai sur sa propre échelle (des minutes face à des jours) ;
    - **Qualité et réseau** : jauges du taux d'acceptation (sur 100 %) et des notes (sur 5), avec un trait gris au niveau du mois précédent ; techniciens actifs, dossiers envoyés et nouveaux clients avec leur pastille d'évolution.
- **Accessibilité** : les barres et jauges sont décoratives (`aria-hidden`) ; chaque valeur et celle du mois précédent sont écrites en texte, dans des listes de définitions.
- **Définitions** : `../fonctionnalites/F29-analytics-pilotage.md`.
- **États** :
  - squelette au chargement ;
  - « Aucune activité ce mois-ci » quand le mois est vide (encart gris au-dessus des tuiles) ;
  - message d'erreur avec « Réessayer » ;
  - pas d'action d'écriture.

## Comptes et organisations

| Page | Permission de lecture | Données | Boutons (permission) → action |
|---|---|---|---|
| A10 `/admin/utilisateurs` (F06) | `admin:user.read` | `GET /v1/admin/users` (recherche) | ligne → `/admin/utilisateurs/{id}` |
| A11 `/admin/utilisateurs/{id}` (F03, F06) | `admin:user.read` | `GET /v1/admin/users/{id}`, `GET /v1/admin/roles` | Suspendre (`admin:user.suspend`) → `POST /v1/admin/users/{id}/suspend` ; Réactiver (idem) → `/reactivate` ; Attribuer un rôle (`admin:role.assign`) → `POST /v1/admin/users/{id}/roles` ; Retirer un rôle (idem) → `DELETE /v1/admin/users/{id}/roles/{roleId}` |
| A12 `/admin/organisations` (F06) | `admin:organization.read` | `GET /v1/admin/organizations` (recherche, type, statut) | ligne → `/admin/organisations/{id}` |
| A13 `/admin/organisations/{id}` (F06) | `admin:organization.read` | `GET /v1/admin/organizations/{id}` | Suspendre (`admin:organization.suspend`) → `POST /v1/admin/organizations/{id}/suspend` ; Réactiver (idem) → `/reactivate` |
| A14 `/admin/roles` (F03) | `admin:role.read` | `GET /v1/admin/roles`, `GET /v1/admin/permissions` | Enregistrer les permissions d'un rôle (`admin:role.update`) → `PUT /v1/admin/roles/{id}/permissions` |
| A15 `/admin/journal` (F05) | `admin:audit.read` | `GET /v1/admin/audit-logs` (filtres : action, ressource, organisation, auteur, période) | aucun (lecture seule) |

Suspendre demande une confirmation avec motif ; le dernier `SUPER_ADMIN` ne peut pas être retiré, et un administrateur ne retire pas ses propres rôles (l'API le refuse).

**Statut A10 à A15** : faites (`app/admin/(console)/utilisateurs/`, `app/admin/(console)/organisations/`, `lib/admin/accounts*.ts`, `lib/admin/account-actions.ts`, `components/admin/`). Comme pour les techniciens, sans la permission de lecture la page n'affiche que « Page introuvable » (`PlatformGate`).
- **A10** : filtres par statut en liens (`?statut=ACTIVE|SUSPENDED`, « Tous » par défaut), recherche `?q=` (adresse e-mail, prénom, nom), 20 comptes par page (`?page=`). Chaque ligne : nom, adresse e-mail, statut (suspendu en rouge), dessous la dernière activité (« Dernière activité le 18 déc. 2026 à 14:32 » ou « Jamais connecté », 2026-12-18), date d'inscription.
- **A11** : en-tête (statut, date et motif de suspension, dernière activité sous le statut ; « C'est votre compte. » sur le sien), puis sections **Suspension** ou **Réactivation** (avec `admin:user.suspend`, absente sur son propre compte), **Compte**, **Rôles plateforme**, **Organisations** (lien vers A13 seulement avec `admin:organization.read`), **Sessions ouvertes** (appareil, dernière activité, expiration). Les rôles se gèrent avec `admin:role.assign` **et** `admin:role.read` (la liste `GET /v1/admin/roles` donne l'identifiant à envoyer ; seuls les rôles `PLATFORM` sont proposés, sans ceux déjà tenus) ; Retirer demande une seconde pression. Sans ces permissions, les rôles se lisent sans bouton.
- **A12** : filtres en liens par type (`?type=CUSTOMER|TECHNICIAN`) et par statut (`?statut=`), cumulables, recherche `?q=` (raison sociale, nom commercial, ville, début du SIRET), 20 par page. Chaque ligne : nom commercial ou raison sociale, type, ville, SIRET, statut, « Archivée ».
- **A13** : en-tête (type, statut, motif, date d'archivage), sections **Suspension** ou **Réactivation** (avec `admin:organization.suspend`), **Identité**, **Membres** (lien vers A11 seulement avec `admin:user.read`), **Établissements** (archivés signalés). L'API renvoie les 100 premiers membres et établissements : « 100 affichés sur N » au-delà.
- Suspendre et réactiver ouvrent une confirmation avec motif obligatoire (3 caractères au moins, conservé dans le journal d'audit) ; en ligne seulement (ADR 0013), désactivé hors connexion. Les refus de l'API (son propre compte, dernier super-administrateur, ses propres rôles) s'affichent sous les boutons.
- **A14** (`app/admin/(console)/roles/`) : rôles groupés en « Équipe Kitchn », « Restaurateurs », « Techniciens » ; chaque rôle avec son nom (glossaire), son code et son nombre de permissions, « Voir les permissions » (descriptions de l'API). `SUPER_ADMIN` : « Toutes les permissions », sans bouton. Avec `admin:role.update`, « Modifier » ouvre des cases à cocher groupées (Administration, Organisations) ; Enregistrer envoie l'ensemble complet (actif seulement s'il y a un changement).
- **A15** (`app/admin/(console)/journal/`, `lib/admin/audit*.ts`), lecture seule, 50 entrées par page, de la plus récente à la plus ancienne. Filtres dans l'adresse : action et ressource (listes), période `?du=`/`?au=` (jours, heure de Paris, bornes incluses), et `?auteur=`, `?organisation=`, `?ressource=…&cible=…` (posés par les liens « Même auteur », « Même ressource » et par les fiches A11 et A13, retirables). Un paramètre mal formé est ignoré. Chaque entrée : action en clair (code brut si inconnue), date, ressource, liens vers la fiche et l'auteur selon les permissions, motif, « Détails » (avant, après, identifiant de requête).
- Un refus 403 d'une action de l'administration affiche un message propre à l'équipe (`lib/admin/action-failure.ts`) : permission retirée en cours de session, ou second facteur à revalider.

## Techniciens

| Page | Permission de lecture | Données | Boutons (permission) → action |
|---|---|---|---|
| A20 `/admin/techniciens` (F10) | `admin:technician.read` | `GET /v1/admin/technician-profiles` (filtre par statut ; « à instruire » par défaut) | ligne → `/admin/techniciens/{id}` |
| A21 `/admin/techniciens/{id}` (F10, F11) | `admin:technician.read` | `GET /v1/admin/technician-profiles/{id}` (avec `allowed_actions`), `GET /v1/admin/technician-profiles/{id}/coverage` | avec `admin:technician.verify`, selon `allowed_actions` : Commencer l'instruction → `/start-review` ; Demander un complément (motif) → `/request-changes` ; Accepter → `/accept` ; Refuser (motif) → `/refuse` ; Suspendre (motif) → `/suspend` ; Réintégrer (motif) → `/reinstate` (toutes sous `POST /v1/admin/technician-profiles/{id}`). Par justificatif : Télécharger → `GET /v1/admin/technician-documents/{id}/download` ; Accepter → `POST …/{id}/accept` ; Refuser (motif) → `POST …/{id}/reject` |
| A22 `/admin/justificatifs` (F10) | `admin:technician.read` | `GET /v1/admin/technician-document-types` | Ajouter un type (`admin:technician.verify`) → `POST /v1/admin/technician-document-types` ; Modifier (exigé, expiration, actif) → `PATCH …/{id}` |

**Statut** : faites (`app/admin/(console)/techniciens/`, `app/admin/(console)/justificatifs/`, `lib/admin/technicians*.ts`, `lib/admin/technician-actions.ts`, `lib/admin/guard.ts`). Sans `admin:technician.read`, les trois pages n'affichent que « Page introuvable », titre de rubrique compris (`PlatformGate`, `lib/admin/guard.ts`) ; le statut HTTP reste 200, la page étant déjà envoyée en flux (le vrai 404 est celui de `proxy.ts`, pour qui n'a aucun rôle plateforme). Sans `admin:technician.verify`, elles se lisent sans aucun bouton (téléchargement des justificatifs gardé).
- **A20** : filtres par statut en liens (`?statut=`, « À instruire » par défaut, « Tous » ; un statut inconnu revient au défaut), recherche `?q=` (raison sociale, SIRET, nom, adresse e-mail), 20 dossiers par page (`?page=`). Chaque ligne : raison sociale, responsable, structure, SIRET, statut, conformité des justificatifs si elle n'est pas « à jour », date d'envoi. Lien vers A22. Vide : phrase selon le filtre.
- **A21** : en-tête (statut, conformité, dernier motif), puis sections **Décision** (boutons tirés d'`allowed_actions` ; chaque décision ouvre une confirmation avec motif : exigé pour Demander un complément, Refuser, Suspendre et Réintégrer, facultatif pour Accepter ; un refus de l'API, par exemple « tous les justificatifs exigés doivent être acceptés », s'affiche sous les boutons et s'efface au changement d'action), **Manquant** (`missing_requirements`), **Justificatifs** (le nom du fichier l'ouvre dans le lecteur de médias, fichier relayé par `/bff/admin/justificatifs/{id}` depuis le lien temporaire `https` donné par l'API ; Accepter, Refuser avec motif, selon les `allowed_actions` du justificatif), **Entreprise**, **Activité** (couverture F11), **Historique**. Dossier inconnu : « Page introuvable ».
- **A22** : une ligne par type (libellé, code, exigé ou facultatif, avec ou sans expiration, inactif atténué) ; « Modifier » ouvre le formulaire sur place (libellé, description, exigé, expiration, actif) ; « Ajouter un type » : code en majuscules (`A-Z`, chiffres, `_`, l'API le valide), libellé, description. Code déjà pris : erreur sur le champ.
- Toutes les décisions sont en ligne seulement (ADR 0013), désactivées hors connexion avec « Connexion nécessaire pour décider ». Confirmation brève après chaque action (notification), puis la page est relue (l'API dit le nouvel état).

## Catalogue

| Page | Permission | Données | Boutons → action |
|---|---|---|---|
| A30 `/admin/catalogue` (F07), faite | `admin:catalog.manage` | `GET /v1/admin/catalog/categories`, `GET /v1/admin/catalog/equipment-types` (`?etat=actifs\|inactifs`, `?q=`, `?categorie=`, `?page=`, 50 par page) | Ajouter (sous-catégorie) → `POST /v1/admin/catalog/categories` ; Modifier → `PATCH …/categories/{id}` ; Ajouter un type → `POST /v1/admin/catalog/equipment-types` |
| A31 `/admin/catalogue/types/{id}` (F07), faite | `admin:catalog.manage` | `GET /v1/catalog/equipment-types/{id}`, `GET /v1/admin/catalog/categories`, `GET /v1/admin/catalog/attribute-definitions` | Enregistrer le type → `PATCH /v1/admin/catalog/equipment-types/{id}` ; Enregistrer les caractéristiques → `PUT …/equipment-types/{id}/attributes` |
| A33 `/admin/catalogue/caracteristiques` (F07), faite | `admin:catalog.manage` | `GET /v1/admin/catalog/attribute-definitions` | Ajouter une caractéristique → `POST /v1/admin/catalog/attribute-definitions` ; Modifier → `PATCH …/attribute-definitions/{id}` |
| A32 `/admin/catalogue/marques` (F08), faite | `admin:catalog.manage` | `GET /v1/admin/catalog/brands` (`?etat=actives\|inactives`, `?q=`, `?page=`), `GET /v1/admin/catalog/equipment-types` (tous, pour les types associés) | Ajouter → `POST /v1/admin/catalog/brands` ; Modifier → `PATCH …/{id}` ; Types associés → `PUT /v1/admin/catalog/brands/{id}/equipment-types` |

- **A30** : types de produits en tête (filtres, recherche, catégorie choisie depuis l'arbre, lien vers A31), puis l'arbre des catégories (Chaud et Froid à la racine, sous-catégories en retrait) ; « Ajouter » crée une sous-catégorie, « Modifier » change nom, position et état. Liens vers A32 et A33.
- **A31** : nom, catégorie, description, actif ; caractéristiques du type en liste ordonnée (monter, descendre, obligatoire, retirer, ajouter), l'ensemble envoyé en une fois ; « Annuler les changements ». Type inconnu : « Page introuvable ».
- **A33** : une ligne par caractéristique (libellé, nature, unité ou choix) ; « Modifier » : libellé, unité (nature Nombre seulement), choix (liste, un par ligne). Code et nature fixés à la création ; code déjà pris : erreur sur le champ.
- **A32** : « Types » ouvre la liste de tous les types (cases à cocher, groupées par Chaud / Froid et catégorie, filtre texte, les types cochés restent visibles) ; l'ensemble est envoyé en une fois. « Modifier » : nom, active.
- Toutes ces actions sont en ligne seulement (ADR 0013).

## Paramètres de la plateforme

| Page | Permission | Données | Boutons → action |
|---|---|---|---|
| A40 `/admin/tarifs` : frais de déplacement (F13 B), faite | `admin:pricing.manage` | `GET /v1/admin/travel-fees` (version en vigueur) | Enregistrer une nouvelle version → `PUT /v1/admin/travel-fees` |
| A41 `/admin/diffusion` : zones, vagues, relance, commission, arrivée (F14), faite ; les cinq réglages du retard (R24 : marge en minutes et en %, délai de réponse, détour, vitesse) sont lus et écrits par l'API mais pas encore dans le formulaire | `admin:dispatch.manage` | `GET /v1/admin/dispatch-settings` | Enregistrer une nouvelle version → `PUT /v1/admin/dispatch-settings` |
| A42 `/admin/devis` : délais des devis (F15), faite | `admin:quote.manage` | `GET /v1/admin/quote-settings` | Enregistrer une nouvelle version → `PUT /v1/admin/quote-settings` |
| A43 `/admin/apparence` : palette de couleurs de tout le site (F06), faite | `admin:appearance.manage` | `GET /v1/admin/appearance` | Enregistrer pour tout le site → `PUT /v1/admin/appearance` |

Chaque enregistrement crée une version (auditée) qui s'applique aux opérations suivantes : la page le rappelle avant de confirmer.

- **A40** : version en vigueur (numéro, date) et départements de chaque zone (fixés par l'API) ; formulaire : montants en euros (envoyés en centimes), coefficients par zone et par urgence en % (100 = ×1). Une saisie qui n'est pas un nombre est signalée sur le champ avant l'envoi ; les bornes et « minimum ≤ maximum » sont vérifiées par l'API (erreur de borne sur le champ ; minimum supérieur au maximum : message sous les boutons). Le front ne calcule aucun frais. En ligne seulement.
- **A43** (2026-12-10) : version en vigueur, puis les trois palettes (Cuivre, Encre, Inox) avec leur échantillon et la mention « en vigueur ». Sélectionner une palette l'essaie aussitôt sur cette page seulement ; « Enregistrer pour tout le site » crée une version (auditée) qui s'applique à tous les visiteurs (restaurateurs, techniciens, administration, pages publiques) ; « Annuler » revient à la palette en vigueur, et quitter la page sans enregistrer aussi. Plus d'aperçu de boutons ni de lien d'exemple, plus de choix propre au navigateur (cookie supprimé). En ligne seulement. La mise en page racine (`app/layout.tsx`) lit `GET /v1/appearance` (public) en cache (`use cache`, étiquette `appearance`, relue en arrière-plan après 60 s, expirée après 5 min sans visite) et pose `data-palette` sur `<html>`. L'enregistrement invalide l'étiquette sur l'instance qui le reçoit (`updateTag`) : la console change aussitôt. Sur une autre instance, la première visite après la minute peut encore montrer l'ancienne palette, les suivantes la nouvelle ; une instance qui démarre (ou une page restée 5 min sans visite) attend la palette à jour. Un onglet déjà ouvert garde sa palette jusqu'au rechargement. API injoignable : palette Cuivre.
- **A41, A42** : même gabarit que A40 (`components/admin/settings-form.tsx`, `settings-page.tsx`) : version en vigueur, champs entiers groupés (A41 : zones, durée des vagues (au moins 10 minutes, rappelé dans l'aide), demande planifiée, relance plus chère, commission sur le déplacement (2026-12-10), arrivée sur place ; A42 : délai de choix, délai de planification), rappel de ce à quoi s'applique la nouvelle version (A41 : vagues lancées ensuite, y compris les demandes en cours de diffusion ; A42 : délais qui commencent ensuite). Saisie non entière signalée sur le champ ; bornes et « zone A < zone B » vérifiées par l'API. Les messages de validation arrivent en français de l'API (`docs/architecture/api.md`).

## Modération

### A50 `/admin/avis` : avis signalés (F23, 2026-12-10)
- **Statut** : faite (`apps/web/app/admin/(console)/avis/`), permission `admin:review.moderate`, entrée « Avis signalés » de l'accueil A03.
- **Affiche** : puces « À traiter » / « Traités » (`?statut=traites`) ; chaque signalement : étoiles, commentaire, motif du technicien, date de l'avis et du signalement, lien vers le compte du technicien ; décision prise et sa date pour les traités. Vide expliqué ; liste indisponible : message.
- **Données** : `GET /v1/admin/review-reports?status=OPEN|RESOLVED`.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Masquer le commentaire | signalement à traiter | en ligne : `POST /v1/admin/review-reports/{id}/resolve` (`COMMENT_HIDDEN`) | toast « Commentaire masqué », la ligne passe dans « Traités » ; les notes restent |
| Conserver l'avis | signalement à traiter | en ligne : idem (`KEPT`) | toast « Avis conservé » |

Prévu : paiements et remboursements (F17), litiges et conversations (F24), indicateurs (F29).

### A55 `/admin/contact` : messages de contact (F06, 2026-12-18)
- **Statut** : faite (`apps/web/app/admin/(console)/contact/`, `lib/admin/contact-message*.ts`), permission `admin:contact.read`, entrée « Messages de contact » de l'accueil A03.
- **Affiche** : puces « À traiter (N) » / « Traités » (`?statut=traites`) ; chaque message : objet, date, nom, adresse e-mail (lien `mailto:` avec « Re : objet »), texte, date de traitement. 20 par page, du plus récent au plus ancien. Vide expliqué ; liste indisponible : message.
- **Données** : `GET /v1/admin/contact-messages?status=OPEN|HANDLED` (`open_count` pour la puce).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Marquer comme traité | message à traiter, `admin:contact.manage` | en ligne : `POST /v1/admin/contact-messages/{id}/handle` | confirmation sur le bouton, le message passe dans « Traités » |
| Remettre à traiter | message traité, `admin:contact.manage` | en ligne : `POST /v1/admin/contact-messages/{id}/reopen` | le message revient dans « À traiter » |
