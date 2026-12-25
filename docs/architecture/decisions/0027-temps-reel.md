# 0027 : Temps réel dans le front (relevé optimisé, SSE ou Socket.IO)

- **Date** : 2026-12-22
- **Statut** : **acceptée** par le propriétaire le 2026-12-25 : **option 1, puis option 2 (SSE)** ; Socket.IO est abandonné. Les deux sont codées (voir « Mise en œuvre ») ; l'option 2 s'allume par Terraform (`realtime_enabled`), appliqué par un humain (`../temps-reel-mise-en-service.md`).
- **Précise ou modifie** :
  - `0003-stack-marketplace.md`, ligne « Temps réel : Socket.IO (adaptateur Redis) », jamais mise en œuvre ; l'option recommandée la remplace ;
  - `0004-authentification-sessions.md` (le navigateur ne détient aucun jeton) ;
  - `0013-interface-hors-ligne-optimiste.md` (interface optimiste, hors ligne d'abord) ;
  - `0010-notifications-sendgrid-redis.md` et `0024-durabilite-files-redis.md` (Redis).
- **Lié** : `../allegement-releves-proposition.md` (allègement des relevés, proposée).

## Contexte
- Aujourd'hui, tout est relevé à intervalle fixe par le BFF : empreinte de R03 toutes les 4 à 10 s, messagerie toutes les 5 s, pastille toutes les 15 s, cloche toutes les 60 s. Le chiffrage par écran est dans la proposition d'allègement : environ 25 appels par minute pour un restaurateur qui suit sa demande avec la messagerie ouverte.
- Deux attentes du produit pèsent sur ce choix :
  - voir sans délai qu'un technicien a accepté, part, arrive, envoie un devis ou un message ;
  - tenir la charge avec des milliers d'écrans ouverts.
- Contraintes du projet :
  1. **Le navigateur ne détient aucun jeton** (ADR 0004). L'adresse de l'API n'est jamais exposée au navigateur (CLAUDE.md) : tout passe par le BFF Next.js, avec des cookies `HttpOnly`.
  2. **Cloud Run** :
     - une requête dure 60 min au plus (5 min par défaut sur nos services) ;
     - une instance qui tient une connexion ouverte est facturée comme occupée et ne redescend pas à zéro ;
     - plusieurs instances tournent en parallèle, sans affinité garantie.
  3. **Redis** (Memorystore) :
     - il est déjà là pour BullMQ (ADR 0010), sur IP privée, joignable par l'API et le worker seulement (le front n'a pas d'accès au réseau privé) ;
     - en dev, `/shutdown` le **supprime** et `/start_all` le recrée sur un nouvel hôte : le temps réel doit survivre à son absence.
  4. **Hors ligne d'abord** (ADR 0013) : la dernière copie reste lisible, les mutations attendent en file ; le temps réel n'est jamais la source de vérité.

## Options

### Option 1 : relevé optimisé, sans canal temps réel
Le paquet B de la proposition d'allègement : une empreinte légère calculée par l'API par écran, des compteurs au lieu des listes, une lecture incrémentale de la messagerie, un intervalle adaptatif (4 s quand le délai compte, jusqu'à 30 s sinon).
- **Pour** : aucune nouvelle brique ni connexion longue. Compatible tel quel avec le hors ligne, Cloud Run (instances qui redescendent à zéro) et l'absence de Redis. Gain estimé de 50 à 70 % d'appels.
- **Contre** :
  - le délai reste celui de l'intervalle (jusqu'à 4 s dans les phases urgentes, 30 s ailleurs) ;
  - la charge reste proportionnelle au nombre d'écrans ouverts, même quand rien ne change.

### Option 2 : SSE (Server-Sent Events) relayés par le BFF, événements réduits à un identifiant
- **Canal**. Le navigateur ouvre `EventSource('/bff/evenements')` : même origine, le cookie suffit, aucun jeton côté navigateur. La route Next.js ouvre en échange un flux vers l'API, `GET /v1/me/events`, avec le jeton de la session, et relaie les événements tels quels. Seule l'API parle à Redis : le front n'a besoin d'aucun accès au réseau privé.
- **Événements**. Ils ne portent qu'un type et un identifiant, par exemple `{"type":"request.changed","id":"…"}`, `conversation.changed`, `notifications.changed`, `offers.changed`. Jamais de donnée métier ni de donnée personnelle.
  - Le front relit ce qui a changé par les routes BFF existantes, et l'API revérifie les droits à chaque lecture.
  - Un événement perdu n'est donc jamais grave : il ne fait que déclencher une lecture.
- **Diffusion entre instances**.
  - Après chaque transition validée (statut, affectation, devis, message, notification), le service concerné publie sur Redis (`PUBLISH`) dans les canaux des personnes concernées, calculées par l'API.
  - Chaque instance de l'API garde un seul abonnement Redis et le distribue à ses flux ouverts.
  - Sans Redis, les écritures ne sont pas bloquées : la publication est simplement sautée.
- **Durée des flux**.
  - L'API ferme chaque flux au bout de 4 à 5 min, sous le délai de Cloud Run sans le relever. `EventSource` se reconnecte seul.
  - Un commentaire de maintien est envoyé toutes les 25 s.
  - À chaque (re)connexion, le front relit une fois l'empreinte de l'écran, pour rattraper ce qui a pu être manqué.
- **Repli**. Hors ligne, flux en échec, Redis absent (l'API répond « dégradé ») : le front revient au relevé de l'option 1, à un intervalle lent. L'interface reste la même.
- **Pour** :
  - délai d'une seconde environ ;
  - plus aucun relevé quand rien ne change ;
  - pas de nouvelle brique (Redis existe), pas d'exception à l'ADR 0004 ;
  - `EventSource` est natif (reconnexion comprise) et passe par HTTP standard ;
  - l'application mobile future peut lire le même flux.
- **Contre** :
  - deux connexions longues par écran ouvert (navigateur → BFF → API) : les instances `my-web-app` et `my-api` restent allumées tant qu'un écran est ouvert. Cela coûte une instance de chaque en continu pendant les heures d'usage, et en dev, plus de mise à zéro tant qu'un onglet reste ouvert ;
  - chaque instance tient au plus `concurrency` flux : régler la concurrence des deux services (80 aujourd'hui, jusqu'à 1 000 possibles) ;
  - un service de plus à écrire dans l'API (publication et flux), avec des tests sur la distribution et la reconnexion.

### Option 3 : Socket.IO (WebSocket), prévu par l'ADR 0003
- **Canal**. Le serveur Socket.IO tourne sur `my-api`, avec l'adaptateur Redis et l'affinité de session de Cloud Run.
- **Pour** :
  - bidirectionnel ;
  - salons et accusés de réception prêts à l'emploi ;
  - délai le plus court.
- **Contre** :
  - **Incompatible avec la règle « pas d'API exposée au navigateur, pas de jeton côté navigateur »**. Next.js (App Router) ne relaie pas les WebSocket : le navigateur devrait se connecter directement à l'API.
  - Il faudrait donc exposer son adresse, gérer CORS et inventer un ticket d'accès à usage unique délivré par le BFF : une exception aux ADR 0004 et à CLAUDE.md, ou bien un service passerelle de plus.
  - L'affinité de session de Cloud Run n'est qu'un « au mieux » : l'adaptateur Redis devient indispensable, et une coupure de Redis (supprimé à chaque `/shutdown` en dev) coupe la diffusion.
  - Le sens client → serveur n'apporte rien : les actions passent déjà par des requêtes HTTP, avec idempotence et file de mutations hors ligne (ADR 0013).
  - Une dépendance de plus côté API et côté front, des connexions longues comme en option 2, et des tests plus lourds (protocole, salons, reconnexion).

## Comparaison

| Critère | 1. Relevé optimisé | 2. SSE par le BFF | 3. Socket.IO |
|---|---|---|---|
| Délai d'affichage | 4 à 30 s | ≈ 1 s | < 1 s |
| Charge quand rien ne change | proportionnelle aux écrans | quasi nulle (maintien toutes les 25 s) | quasi nulle |
| Coût Cloud Run | instances à zéro la nuit | une instance web et une API allumées pendant l'usage | idem 2, plus l'affinité |
| Navigateur sans jeton, API non exposée (ADR 0004) | oui | oui | non (exception ou passerelle) |
| Redis absent (dev après `/shutdown`) | sans effet | repli sur le relevé | diffusion coupée |
| Hors ligne d'abord (ADR 0013) | oui | oui (événements = indices, relecture) | oui si utilisé de même |
| Nouvelle dépendance | aucune | aucune (EventSource natif, Redis existant) | `socket.io`, `@socket.io/redis-adapter` |
| Effort | petit à moyen | moyen | grand |

## Recommandation
**Option 1 d'abord, puis option 2 sur les écrans où le délai compte**, et abandon de Socket.IO dans l'ADR 0003.
1. Le paquet B de la proposition d'allègement (option 1), mesuré avant et après par un test de charge. Il sert ensuite de repli à l'option 2.
2. L'option 2 sur R03, T13, la messagerie, la cloche et les propositions du technicien. Les autres pages gardent le relevé lent ou leur cache (`staleTime`).
3. Conditions pour passer à l'option 2 : un test de charge qui montre que le relevé optimisé ne suffit plus, ou une exigence produit de délai inférieur à quelques secondes ; et le coût des instances toujours allumées accepté par le propriétaire.

## Mise en œuvre de l'option 1 (2026-12-25)
- `GET /v1/service-requests/{id}/tracking` : empreinte, messages non lus et rythme conseillé en une lecture courte (module `tracking`).
- `GET …/messages?after=` : les nouveaux messages seulement ; `GET …/messages/unread-count` : le nombre seul.
- Front : `lib/offline/use-adaptive-polling.ts` allonge l'écart quand rien ne change. Les délais des moments urgents n'ont pas changé : 4 s pendant la recherche, 10 s pour le départ, l'arrivée et le devis. Messagerie ouverte : 5 s pendant un échange, jusqu'à 15 s au calme.
- BFF : les lectures `/v1/me/…` ne relisent plus le contexte de session (1 appel au lieu de 4) ; l'organisation des autres lectures est gardée 60 s par session (`lib/bff/organization.ts`).

Mesure locale, conversation de 30 messages récents, conversation calme, appels reçus par l'API :

| Écran, une minute | Avant | Après |
|---|---|---|
| R03, technicien en route, messagerie fermée | 14 appels, 50 Ko | 7 appels, 1 Ko |
| R03, messagerie ouverte | 26 appels, 149 Ko | 12 appels, 42 Ko |
| T13, mission | 8 appels, 34 Ko | 3 appels, moins de 1 Ko |
| R01, liste des demandes | 4 appels, 2 Ko | 1 appel, moins de 1 Ko |
| T10, propositions | 16 appels, 6 Ko | 4 appels, 1 Ko |
| **Total** | **68 appels, 241 Ko** | **27 appels, 44 Ko** |

Les 42 Ko restants viennent du recouvrement de 30 s : les 30 messages venaient d'être écrits. Le test de charge en dev (`tests-de-charge.md`, `K6_LEGACY=1` pour l'ancien rythme) reste à lancer.

## Mise en œuvre de l'option 2 (2026-12-25)
- **Annonce des changements** (`apps/api/src/core/events/`) : `ChangePublisher` calcule les destinataires et publie sur Redis, canal `events`, un type et un identifiant. Une écriture réussie sur une demande, une affectation, une proposition ou un devis est annoncée par un intercepteur commun (`modules/events/announce.interceptor.ts`) : une nouvelle route ne peut pas l'oublier ; `@Announces(…)` règle les exceptions (message, lecture, position). Les traitements du worker (vagues, retards, délais des devis) l'appellent eux-mêmes.
- **Destinataires** : les membres qui voient tous les établissements de l'organisation cliente, ceux à qui l'établissement est attribué, le technicien concerné et ceux qui gèrent son équipe. Le restaurateur reçoit l'identifiant de la demande, le technicien celui de son affectation, jamais l'inverse.
- **Flux** : `GET /v1/me/events`, relayé par `/bff/evenements`. Fermé au bout de 4 min environ, signe de vie toutes les 25 s, 50 flux par instance (`REALTIME_MAX_STREAMS`) et 8 par personne. Au-delà, sans Redis ou éteint : réponse 204, le front garde les relevés de l'option 1.
- **Front** (`lib/offline/live.ts`) : un flux par onglet, fermé 30 s après que l'onglet est caché. Flux ouvert : aucun relevé périodique (voir la correction du 2026-12-25 ; à l'origine, un relevé de sécurité toutes les 1 à 2 min). T13 est désormais relue seule quand la mission change.

Mesure locale, mêmes écrans que ci-dessus, avec Redis et deux instances de l'API :

| Pour les cinq écrans | Avant | Option 1 | Option 2 |
|---|---|---|---|
| Appels à l'API par minute | 68 | 27 | 4 |

| Délai d'affichage | Mesuré |
|---|---|
| Message, pastille | moins de 0,5 s |
| Nouvelle proposition, arrivée du technicien | 1 à 1,4 s |

Redis coupé, les relevés reprennent seuls ; revenu, le temps réel reprend en moins de 45 s. Non mesuré : la tenue en charge sur Cloud Run.

## Décidé par le propriétaire
Points soumis au choix ; le premier est tranché (1 puis 2), les délais actuels sont gardés, le coût du point 3 est à surveiller à la mise en service du SSE.
1. Le choix (1 seule, 1 puis 2, ou 3), et l'abandon de Socket.IO dans l'ADR 0003 si 2 est retenu.
2. Le délai visé dans les phases urgentes (recherche, technicien en route, devis), qui fixe l'intervalle de l'option 1 ou le passage à l'option 2.
3. Option 2 : le coût d'une instance `my-web-app` et d'une instance `my-api` allumées pendant les heures d'usage, et en dev la fin de la mise à zéro tant qu'un onglet reste ouvert.

## Conséquences si l'option 2 est retenue
- **API** :
  - un module `events` : publication après chaque transition, flux `GET /v1/me/events` en `@AuthenticatedOnly()` ;
  - les canaux sont calculés par l'API, en appliquant les mêmes règles de visibilité que les lectures ;
  - tests : qui reçoit quoi, isolation entre organisations (une organisation ne reçoit jamais l'identifiant d'une demande d'une autre), reconnexion, absence de Redis.
- **Front** : une route `/bff/evenements` qui relaie le flux, et un fournisseur commun qui invalide les requêtes React Query et repasse au relevé en cas d'échec.
- **Infra** : la concurrence de `my-api` et `my-web-app` est à régler ; le délai des services ne change pas (les flux se ferment avant 5 min).
- **Documentation** : ADR 0003 (ligne « Temps réel »), `vue-ensemble.md`, `routes.md`.

### Correction du 2026-12-25 : relevés qui continuaient
- **Neuvième flux refusé** : une page rechargée plusieurs fois pouvait épuiser les 8 places d'une personne et la laisser aux relevés. Le nouveau flux remplace maintenant le plus ancien.
- **API gelée entre deux requêtes** (Cloud Run) : la connexion à Redis est vérifiée à l'ouverture d'un flux et attendue 5 s au plus, au lieu d'un refus immédiat ; une connexion muette est remplacée, une annonce perdue est republiée une fois.
- **Relevés de sécurité supprimés** flux ouvert (ils tournaient toutes les 1 à 2 min) : tout est relu à la réouverture du flux, toutes les 4 à 5 min.
- **Premier nouvel essai** après un refus : 5 s au lieu de 30 s, puis le double à chaque fois jusqu'à 5 min.
- Le 204 dit pourquoi dans l'en-tête `X-Realtime` (`docs/architecture/temps-reel-mise-en-service.md`).

### Préchargement par les événements (validé par le propriétaire le 2026-12-25)
- **Messages** : la page de suivi tient la conversation à jour, messagerie fermée ou ouverte (`components/messages/use-conversation.ts`). Un message annoncé = **une** requête (`…/messages?apres=<dernier connu>`), qui rapporte le message et le nombre de non lus ; la route `/bff/…/messages/non-lus` disparaît. Le message reste non lu tant que la messagerie n'est pas ouverte.
- **Images** : les 6 dernières photos (3 Mo au plus chacune) et chaque nouvelle sont chargées d'avance ; jamais les vidéos, ni rien en mode économie de données.
- **Suivi** : les interventions en cours **à l'écran** (accueils, listes) sont préchargées une fois, puis une fois par événement qui les concerne, regroupés sur 1 s (`lib/offline/preload.tsx`). Le lien porte une version (`?maj=…`), retirée de l'adresse à l'ouverture : seule cette adresse est gardée, 5 min au plus et dans le navigateur ; une navigation ordinaire lit toujours l'API. Un événement arrivé entre le préchargement et le clic fait relire la page aussitôt.
- Sans flux ouvert, onglet caché ou en économie de données : aucun préchargement, relevés habituels.
- Vérifié par `apps/web/e2e/prechargement.e2e.ts`, qui coupe toutes les lectures avant le clic.
