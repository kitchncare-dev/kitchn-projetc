# 0013 : Interface optimiste et hors ligne d'abord (front web)

- **Date** : 2026-12-06
- **Statut** : proposée ; décision du propriétaire sur le principe (2026-12-06), à relire avant la première PR du socle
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

Contraintes existantes : le navigateur ne parle jamais à l'API et ne détient aucun jeton (ADR 0004) ; toutes les règles métier sont dans l'API ; le front affiche et relaie.

Constats techniques (2026-12-06) :
- Next.js 16 fournit `experimental.useOffline` et le hook `useOffline` (`next/offline`) : une navigation ou une **action serveur** qui échoue faute de réseau reste en attente et **est rejouée automatiquement** au retour du réseau (en mémoire, pas après fermeture de l'onglet).
- L'API n'implémente pas encore `Idempotency-Key` (prévu par `api.md`) : rejouer un `POST` dont la réponse s'est perdue peut créer un doublon.
- Seules les fiches d'équipement et les devis portent un champ `version` (contrôle de concurrence, 409 si obsolète).

## Décision

### 1. Deux familles d'actions
- **Actions en file** (optimistes, rejouables) : tout ce qui ne prévient personne et n'engage pas d'argent : brouillon de demande et ses photos, fiche d'équipement, informations du compte et de l'organisation, notes, préférences, dépôt d'un justificatif.
- **Actions à confirmer en ligne** (jamais optimistes, jamais en file) : elles préviennent des personnes, engagent un prix ou dépendent du moment présent.
  - Restaurateur : envoyer une demande ; accepter ou refuser une hausse des frais ; accepter, planifier ou refuser un devis ; choisir un créneau ; annuler une demande.
  - Technicien : accepter ou décliner une proposition (premier arrivé, premier servi) ; « Je pars » ; **envoi de position** (rejouer des positions plus tard fausserait le contrôle d'arrivée de 10 minutes à 200 m) ; envoyer un diagnostic ou un devis (le client attend une réponse dans des délais fixés).
  - Hors ligne, le bouton de ces actions est **désactivé** avec la phrase « Connexion nécessaire pour … » (hook `useOffline`). Sans ce blocage, `experimental.useOffline` rejouerait l'action au retour du réseau, au tarif et dans la situation du moment de l'envoi réel.
  - Au retour du réseau, l'utilisateur revoit les informations à jour (frais relus, statut) avant de confirmer.
  - Exemple, nouvelle demande : hors ligne, le brouillon et les photos sont gardés en file ; « Envoyer la demande » exige une connexion et affiche les frais relus à ce moment.

### 2. Lecture : cache client par le BFF
- Bibliothèque : **TanStack Query** (`@tanstack/react-query`) pour le cache, les états de chargement, les mises à jour optimistes et la file (`setMutationDefaults`, mutations en pause hors ligne, `resumePausedMutations`).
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
  - **jamais en cache** : `/connexion`, `/inscription…`, `/mot-de-passe-oublie`, `/reset-password`, `/verify-email`, `/api/health`, les `POST` (actions serveur), toute réponse portant `Set-Cookie`, les réponses autres que 200.
- Si un précache des fichiers de build devient nécessaire (première ouverture hors ligne), Serwist (exemple Turbopack fourni) sera proposé par une nouvelle PR justifiée.
- Bandeau global « Hors ligne : vos modifications seront envoyées au retour du réseau » (hook `useOffline`), et nombre d'actions en attente.

### 5. Interface optimiste
- Une action en file s'affiche aussitôt, **marquée « En attente d'envoi »** tant que l'API n'a pas répondu ; jamais présentée comme confirmée.
- En cas de refus de l'API, l'affichage revient à l'état du serveur et le message de l'API est montré à l'endroit de l'action.

### 6. Conflits : le serveur fait foi
- Pas de fusion côté client, jamais d'écrasement silencieux.
- 409 sur `version` (équipement, devis) ou transition refusée : relecture de la ressource, message « Modifié entre-temps : vos changements n'ont pas été appliqués », **saisie de l'utilisateur conservée** pour qu'il la réapplique.
- 422 (donnée refusée) : la mutation est retirée de la file, l'erreur affichée sur le champ concerné.
- 401 pendant le rejeu : la file est gardée (sans données de session), l'utilisateur se reconnecte, puis la file reprend — si c'est le même utilisateur ; sinon elle est purgée.
- Ordre : les mutations d'une même ressource sont rejouées dans l'ordre (portée TanStack `scope`).
- Rejeu après un déploiement : une action serveur introuvable (onglet resté sur l'ancienne version) déclenche un rechargement, puis le rejeu par le nouveau code (la file ne garde que la clé de la mutation et ses variables, jamais de fonction).

### 7. Squelettes
- Toute page ou bloc qui charge des données a un squelette à la forme du contenu (déjà exigé par `kitchn-design`) ; les pages à plusieurs blocs ont un squelette par bloc (une `Suspense` par bloc) plutôt qu'un seul pour la page.

## Manques côté API (à prévoir)
- **`Idempotency-Key`** sur les `POST` qui créent (demande, équipement, bibliothèque, pièce jointe, justificatif) : sans lui, une création rejouée après une réponse perdue peut faire un doublon. En attendant, le front garde l'identifiant renvoyé par la première création et passe ensuite en `PATCH` (déjà fait pour la nouvelle demande).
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
