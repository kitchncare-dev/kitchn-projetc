# 0013 : Interface optimiste et hors ligne d'abord (front web)

- **Date** : 2026-12-06
- **Statut** : acceptée (2026-12-06) ; complétée le même jour par six mécanismes d'interface (section 8)
- **Modifie** : `0004-authentification-sessions.md` (des **données**, jamais des jetons, sont gardées sur l'appareil ; le navigateur lit des données par le BFF)
- **S'appuie sur** : `../api.md` (format d'erreur, `version`, `Idempotency-Key`), `../securite.md`

## Contexte
Restaurateurs et techniciens utilisent Kitchn au téléphone, en cuisine ou en intervention, avec un réseau souvent mauvais (sous-sol, chambre froide, zone blanche). Le propriétaire demande que **toute nouvelle page**, et les pages déjà faites, appliquent six règles :
1. **interface optimiste** : une action s'affiche tout de suite, sans attendre l'API ;
2. **squelettes de chargement** pour les pages volumineuses à plusieurs blocs ;
3. **cache côté client** : une page déjà vue s'affiche sans attendre ;
4. **hors ligne d'abord** : ce qui a été vu reste lisible sans réseau ;
5. **file de mutations persistante** : une action faite hors ligne est gardée (même après fermeture de l'onglet) et envoyée au retour du réseau ;
6. **résolution des conflits** quand l'action rejouée ne correspond plus à l'état du serveur.

Il y ajoute six mécanismes pour faciliter la navigation : **annuler / rétablir**, **suggestions à la saisie**, **actions groupées**, **valeurs par défaut intelligentes**, **notifications éphémères** (toasts) et **affichage progressif** (section 8).

Contraintes existantes : le navigateur ne parle jamais à l'API et ne détient aucun jeton (ADR 0004) ; toutes les règles métier sont dans l'API ; le front affiche et relaie.

Constats techniques (2026-12-06) :
- Next.js 16 fournit `experimental.useOffline` et le hook `useOffline` (`next/offline`) : une navigation ou une **action serveur** qui échoue faute de réseau reste en attente et **est rejouée automatiquement** au retour du réseau (en mémoire, pas après fermeture de l'onglet).
- L'API accepte l'en-tête `Idempotency-Key` sur les créations et les décisions sensibles (`api.md`, depuis la migration `idempotency_keys`) : un `POST` rejoué avec la même clé renvoie la réponse enregistrée, sans doublon. Clés conservées 8 jours.
- Seules les fiches d'équipement et les devis portent un champ `version` (contrôle de concurrence, 409 si obsolète).

## Décision

### 1. Deux familles d'actions
- **Actions en file** (optimistes, rejouables) : tout ce qui ne prévient personne et n'engage pas d'argent : brouillon de demande et ses photos, fiche d'équipement (ajout, archivage, restauration), lecture des notifications (une, ou toutes), informations du compte et de l'organisation, notes, préférences, dépôt d'un justificatif. Sortes enregistrées dans le code : `lib/offline/handlers.ts`.
- **Actions à confirmer en ligne** (jamais optimistes, jamais en file) : elles préviennent des personnes, engagent un prix ou dépendent du moment présent.
  - Restaurateur : envoyer une demande ; accepter ou refuser une hausse des frais ; accepter, planifier ou refuser un devis ; choisir un créneau ; annuler une demande.
  - Technicien : accepter ou décliner une proposition (premier arrivé, premier servi) ; « Je pars » ; **envoi de position** (rejouer des positions plus tard fausserait le contrôle d'arrivée de 10 minutes à 200 m) ; envoyer un diagnostic ou un devis (le client attend une réponse dans des délais fixés).
  - Hors ligne, le bouton de ces actions est **désactivé** avec la phrase « Connexion nécessaire pour … » (hook `useOffline`). Sans ce blocage, `experimental.useOffline` rejouerait l'action au retour du réseau, au tarif et dans la situation du moment de l'envoi réel.
  - Au retour du réseau, l'utilisateur revoit les informations à jour (frais relus, statut) avant de confirmer.
  - Exemple, nouvelle demande : hors ligne, le brouillon et les photos sont gardés en file ; « Envoyer la demande » exige une connexion et affiche les frais relus à ce moment.

- **Message (précision du 2026-12-28)** : son brouillon et ses envois interrompus sont gardés sur l'appareil, hors de la file (`lib/messages/outbox.ts`). Un message interrompu attend « Réessayer » : il n'est jamais renvoyé tout seul.

### 2. Lecture : cache client par le BFF
- Bibliothèque : **TanStack Query** (`@tanstack/react-query`) pour le cache, les états de chargement et l'affichage optimiste.
- **File des actions : écrite à la main** (`lib/offline/outbox.ts`, amendement du 2026-12-06, à la construction du socle), et non avec les mutations en pause de TanStack Query, qui ne conviennent pas ici : une mutation en erreur n'est jamais reprise, une mutation en cours à la fermeture de l'onglet est perdue, et une session expirée ferait perdre l'action. La file garde chaque action dans IndexedDB avec son propriétaire, son état (`pending`, `sending`, `failed`) et ses étapes déjà faites ; elle n'accepte que les sortes enregistrées dans `lib/offline/handlers.ts` (aucune action « à confirmer en ligne ») ; un verrou (`navigator.locks`) évite que deux onglets l'envoient en même temps.
- Premier affichage rendu par le serveur (composant serveur), puis les données passent dans le cache client (`initialData` ou hydratation) : pas d'écran vide.
- Lectures côté navigateur : **un Route Handler GET par ressource**, sous `app/bff/…`, qui relaie l'appel à l'API avec le jeton du cookie. **Pas de relais générique** (`/api/[...path]`), qui exposerait toute l'API au navigateur.
- Les écritures passent par des **actions serveur** (contrôle d'origine fourni par Next.js), appelées depuis les `mutationFn`.

### 3. Données gardées sur l'appareil
- Cache persistant dans **IndexedDB** (`idb-keyval`), par `@tanstack/query-async-storage-persister` ; la file de mutations y est aussi gardée. Les fichiers en attente (photos) sont rangés à part dans IndexedDB, sous un identifiant repris dans les variables de la mutation (le persisteur ne sérialise pas les `Blob`).
- Le cache porte l'**identifiant de son propriétaire** (utilisateur connecté). Il est **entièrement purgé** (cache des requêtes, IndexedDB, Cache Storage du service worker) :
  - à la déconnexion (bouton client : purge, puis action serveur de déconnexion) ;
  - quand une lecture du BFF reçoit 401 ou que la session ne peut plus être renouvelée ;
  - quand l'utilisateur connecté n'est pas le propriétaire du cache (appareil partagé).
- Aucun jeton dans IndexedDB, `localStorage`, `sessionStorage` ou le cache du service worker (ADR 0004 inchangé sur ce point).
- Durée maximale du cache : 7 jours sans visite, puis purge.

### 4. Hors ligne : service worker
- `experimental.useOffline: true` (Next.js) et un **service worker écrit à la main** (`public/sw.js`, sans dépendance) :
  - fichiers statiques `/_next/static/…` : cache d'abord (noms versionnés) ;
  - navigations et données RSC des pages connectées : **réseau d'abord**, cache en secours (ainsi `proxy.ts` s'exécute toujours quand il y a du réseau : renouvellement de session, redirections) ;
  - **jamais en cache** : `/connexion`, `/inscription…`, `/mot-de-passe-oublie`, `/reset-password`, `/verify-email`, `/api/health`, les `POST` (actions serveur), `/bff/…` (déjà gardé par le cache client), les réponses autres que 200 ou redirigées. (Un service worker ne peut pas lire `Set-Cookie` : la règle « pas de réponse portant `Set-Cookie` » ne peut pas être vérifiée ; seules des pages de l'espace connecté sont gardées, et effacées à la déconnexion.)
- Si un précache des fichiers de build devient nécessaire (première ouverture hors ligne), Serwist (exemple Turbopack fourni) sera proposé par une nouvelle PR justifiée.
- Bandeau global « Hors ligne : vos modifications seront envoyées au retour du réseau » (hook `useOffline`), et nombre d'actions en attente.

### 5. Interface optimiste
- Une action en file s'affiche aussitôt, **marquée « En attente d'envoi »** tant que l'API n'a pas répondu ; jamais présentée comme confirmée.
- En cas de refus de l'API, l'affichage revient à l'état du serveur et le message de l'API est montré à l'endroit de l'action.

### 6. Conflits : le serveur fait foi
- Pas de fusion côté client, jamais d'écrasement silencieux.
- 409 sur `version` (équipement, devis) ou transition refusée : relecture de la ressource, message « Modifié entre-temps : vos changements n'ont pas été appliqués », **saisie de l'utilisateur conservée** pour qu'il la réapplique.
- 422 (donnée refusée) ou 409 : l'action passe « Non envoyé » avec le message de l'API, **saisie gardée** ; la personne choisit « Réessayer » ou « Supprimer » (bandeau de l'espace). Service indisponible : nouvel essai 30 s plus tard. Session expirée : la file s'arrête et attend la reconnexion du même utilisateur.
- 401 pendant le rejeu : la file est gardée (sans données de session), l'utilisateur se reconnecte, puis la file reprend — si c'est le même utilisateur ; sinon elle est purgée.
- Ordre : les mutations d'une même ressource sont rejouées dans l'ordre (portée TanStack `scope`).
- **Doublons** : chaque mutation reçoit à sa création une clé `Idempotency-Key` (UUID), gardée dans ses variables et renvoyée à chaque rejeu ; une création rejouée après une réponse perdue renvoie donc l'objet déjà créé. Une opération en plusieurs appels (brouillon, puis photos) dérive une clé par appel (`<clé>:photo-2`). Les variables d'une mutation en file ne sont **jamais réécrites** : une modification faite ensuite devient une nouvelle mutation (`PATCH`) dans la même portée ; la création est rejouée telle quelle avec sa clé, renvoie l'identifiant, puis la modification s'applique. 409 `idempotency_in_progress` : nouvel essai plus tard ; 422 `idempotency_key_reused` : erreur de programmation, mutation retirée et signalée.
- Rejeu après un déploiement : une action serveur introuvable (onglet resté sur l'ancienne version) déclenche un rechargement, puis le rejeu par le nouveau code (la file ne garde que la clé de la mutation et ses variables, jamais de fonction).

### 7. Squelettes
- Toute page ou bloc qui charge des données a un squelette à la forme du contenu (déjà exigé par `kitchn-design`) ; les pages à plusieurs blocs ont un squelette par bloc (une `Suspense` par bloc) plutôt qu'un seul pour la page.

### 8. Mécanismes d'interface
Chaque mécanisme s'applique là où il sert ; la fiche de la page (`docs/web/`) dit lesquels elle utilise et pourquoi.

**Notifications éphémères (toasts)**
- Composant maison (`components/ui/toaster`), **sans dépendance** : une seule zone `aria-live="polite"` (`role="status"`) ; `role="alert"` pour une erreur.
- Usage : proposer « Annuler », « Rétablir » ou « Réessayer », et signaler une erreur.
- **Confirmation sans fenêtre (2026-12-18, demande du propriétaire)** : une simple confirmation (« Équipement ajouté », « Gardé sur cet appareil »), sans bouton, n'ouvre plus de toast : lors d'actions successives, les fenêtres s'empilaient et masquaient l'écran. Le bouton (ou le lien) qui a lancé l'action s'entoure un instant (1,6 s) de cuivre et porte une coche ronde (attribut `data-action-confirmed`, styles dans `globals.css`, animation coupée si le mouvement est réduit : le changement de couleur reste). Le texte reste annoncé aux lecteurs d'écran (zone `role="status"`). Si l'élément a disparu (ligne retirée, page quittée), le changement de la page tient lieu de confirmation. Une erreur de saisie reste **à côté du champ**, jamais seulement dans un toast.
- Placement : en bas, au-dessus de la barre de navigation sur mobile ; en bas à droite sur ordinateur. Trois au plus à la fois, le plus récent en bas.
- Durée : 5 s ; **10 s au moins** pour un toast qui porte une action ; minuteur en pause au survol et au focus ; fermeture au clavier (Échap) et par un bouton. Un toast d'erreur qui demande une action ne disparaît pas seul (WCAG 2.2.1).

**Annuler / rétablir**
- Actions en file : « Annuler » dans le toast pendant 10 s.
  - Mutation pas encore envoyée : retirée de la file, l'affichage revient en arrière.
  - Déjà envoyée : annulation par la **route inverse de l'API**, elle-même mise en file (archiver / restaurer un équipement, ajouter / retirer une pièce jointe d'un brouillon, ajouter / retirer une entrée d'historique).
  - Après une annulation, le toast propose « Rétablir » (même mécanisme dans l'autre sens).
- Une action sans route inverse n'a pas d'annulation : elle est **confirmée avant** (fenêtre de confirmation qui dit ce qui sera perdu).
- Actions à confirmer en ligne (section 1) : **pas d'annulation après coup** (quelqu'un a déjà été prévenu) ; l'annulation métier passe par sa route (annuler une demande), avec ses règles. **Délai de grâce avant l'envoi d'une demande** (tranché par le propriétaire le 2026-12-06) : une fois le brouillon et ses photos enregistrés, l'envoi aux techniciens part après 10 s. Depuis le 2026-12-10 (demande du propriétaire), ce délai est masqué : l'écran de recherche s'affiche tout de suite, avec « Annuler la demande » jusqu'à l'envoi réel. Annuler ne supprime rien : la demande reste en brouillon, de nouveau modifiable, et peut être renvoyée (nouveau délai) ou laissée dans les brouillons. Quitter la page pendant le délai envoie tout de suite (l'écran a annoncé l'envoi), par une requête `keepalive` à la même clé d'idempotence. Pendant le délai, la saisie est figée ; hors ligne à l'échéance, rien ne part et la demande reste en brouillon.
- Saisie : annuler / rétablir du navigateur dans les champs (Ctrl+Z, Ctrl+Maj+Z) conservé ; un formulaire de modification propose « Annuler les modifications » (retour à l'état du serveur).

**Suggestions à la saisie (autosuggest)**
- Motif ARIA « combobox » (liste `listbox`, `aria-activedescendant`, flèches, Entrée, Échap) ; zones de 44 px sur mobile.
- Sources : listes déjà en cache client (types du catalogue, équipements, établissements, marques), filtrées sur l'appareil, sans accents ni casse : elles marchent **hors ligne**. Suggestions récentes en tête (cache de l'utilisateur, purgé à la déconnexion).
- La saisie libre reste possible quand l'API l'accepte (type d'équipement hors catalogue).
- Une liste qui dépasse 100 éléments (limite de pagination) demandera un paramètre de recherche côté API (manque listé plus bas). Suggestions d'adresses : prestataire de géocodage, donc ADR à valider par le propriétaire.

**Actions groupées**
- Sélection par cases à cocher dans les listes (Maj + clic pour une plage sur ordinateur), barre d'action qui affiche le nombre sélectionné, « Tout sélectionner » limité à la page affichée.
- Uniquement pour des actions **en file** : chaque élément devient une mutation (même portée, clé d'idempotence propre), puis un toast résume (« 3 équipements archivés, 1 refusé ») avec le détail des refus et « Annuler » pour ceux qui ont réussi. Routes groupées existantes utilisées quand elles existent (`notifications/read-all`, `libraries/{id}/equipment/batch`).
- Jamais pour une action à confirmer en ligne (refuser plusieurs devis, accepter plusieurs propositions).

**Valeurs par défaut intelligentes**
- Pré-remplir ce que le contexte permet : choix unique masqué (un seul établissement), équipement venant de la page d'où l'on arrive, urgence « normale », date planifiée au lendemain 9 h, dernier établissement utilisé (cache de l'utilisateur).
- Jamais par défaut : un consentement (conditions, acceptation d'un devis), un montant, un choix qui prévient quelqu'un.
- La valeur par défaut est visible et modifiable ; l'API reste seule juge (le front ne calcule ni prix ni droit).

**Affichage progressif**
- Le chemin principal d'abord ; le facultatif derrière « Plus de détails » (`button` avec `aria-expanded`, ou `<details>`), les champs conditionnels seulement quand ils servent (date seulement pour « planifiée »).
- Une erreur dans une partie repliée l'ouvre et y place le focus ; l'état ouvert ou fermé est conservé pendant la saisie.

### 9. Limite connue : action « à confirmer en ligne » coupée en plein envoi
Constaté à la construction du socle (test du 2026-12-06) : avec `experimental.useOffline`, une action serveur dont la réponse est perdue est **rejouée automatiquement** au retour du réseau. Si la requête avait atteint l'API, la clé `Idempotency-Key` rend le rejeu sans effet (même réponse). Si elle ne l'avait pas atteinte, elle part au retour du réseau, éventuellement bien plus tard. À trancher : passer ces actions par un `POST` vers un gestionnaire de route (non rejoué par Next.js), ou accepter la limite.

## Manques côté API (à prévoir)
- ~~`Idempotency-Key` sur les `POST` qui créent~~ : fait (`api.md`, migration `idempotency_keys`). Reste : **purge des clés expirées par une tâche périodique dédiée** (décidée le 2026-12-06, à implémenter). `app_runtime` n'a pas de `DELETE` sur `idempotency_keys` : la tâche demandera un droit ou une fonction dédiés, à décider dans sa migration.
- **Recherche** (`?q=`) sur les listes qui peuvent dépasser 100 éléments (équipements, demandes), pour les suggestions.
- **Routes groupées** si une action groupée fréquente devient lente en appels unitaires (archiver des équipements, marquer des notifications lues).
- **`version`** sur les autres ressources modifiables à plusieurs (demande en brouillon, établissement, organisation, profil technicien).

## Dépendances ajoutées (front)
| Paquet | Pourquoi |
|---|---|
| `@tanstack/react-query` | cache client, mutations optimistes, file des mutations en pause hors ligne |
| `@tanstack/react-query-persist-client`, `@tanstack/query-async-storage-persister` | garder cache et file dans IndexedDB entre deux ouvertures |
| `idb-keyval` | accès minimal à IndexedDB (cache, file, fichiers en attente) |

## Conséquences
- Pages connectées : composant serveur pour le premier rendu, composant client branché sur le cache pour la suite.
- Chaque nouvelle ressource lue par le navigateur ajoute un Route Handler `app/bff/…` (relu à chaque revue : pas de relais générique).
- Chaque action est classée « en file » ou « à confirmer en ligne » dans la fiche de sa page (`docs/web/`).
- Tests : parcours hors ligne dans un navigateur (`setOffline`), service worker actif vérifié, purge à la déconnexion vérifiée.
- Données personnelles sur l'appareil : à mentionner dans la politique de confidentialité.
- Toasts et fenêtres de confirmation : composants maison dans `components/ui/`, réglés par le thème (`kitchn-design`).

## Questions ouvertes (au propriétaire)
- ~~Délai de grâce avant l'envoi réel d'une demande~~ : tranché le 2026-12-06 (section 6), 10 s.
