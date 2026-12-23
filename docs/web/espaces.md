# Espaces du front : restaurateur, technicien, administration

- **Statut** : proposition, à valider par le propriétaire (2026-12-05). **Codé** : `proxy.ts`, contexte de session (`lib/session/context.ts`), en-tête d'espace avec « Se déconnecter » (`components/site/space-header.tsx`), espaces restaurateur et technicien (`app/(restaurateur)/layout.tsx`, `app/technicien/layout.tsx`), organisation active (`kitchn_org`, `lib/session/spaces.ts`) et pages `/bienvenue` et `/choisir-un-espace` (2026-12-07). Espace d'administration : accès, second facteur et accueil (2026-12-08, `pages-admin.md`). Reste : rubriques de l'administration, bandeau d'organisation changée, pages en lecture seule d'une organisation suspendue.

## Session et renouvellement (codé)
- `proxy.ts` (nom de l'ancien `middleware` dans cette version de Next.js) s'applique à `/`, aux pages de l'espace restaurateur (`/accueil`, `/demandes/...`, `/equipements/...`, `/notifications`, `/compte/...`), à `/technicien/...`, à `/bienvenue/...` et à `/choisir-un-espace`, **sauf aux préchargements de liens** : l'API révoque toute la session si un même refresh token est présenté deux fois, et des préchargements simultanés le feraient.
- Jeton d'accès expiré (10 min) mais refresh token présent : `POST /v1/auth/refresh`, nouveaux cookies posés sur la réponse et transmis à la page dans la requête. Les pages et `layout.tsx` ne peuvent pas réécrire les cookies ; elles lisent seulement.
- Refresh refusé (400, 401) : les deux cookies (et `kitchn_org`, `kitchn_establishment`) sont effacés ; `/` affiche l'accueil public, un espace renvoie à `/connexion?suite=…`.
- API indisponible ou limite de débit pendant le renouvellement (5xx, 429, réseau) : les cookies sont **gardés** ; `/` affiche l'accueil public, un espace affiche sa page « Service indisponible » avec « Réessayer ».
- `/` avec session : `GET /v1/me/organizations`, puis la règle de l'organisation active (ci-dessous, `lib/session/space-home.ts`) : accueil de son espace (`/technicien` ou `/accueil`), `/choisir-un-espace` s'il faut choisir, `/bienvenue` sans organisation. La connexion sans adresse de retour applique la même règle.
- Les liens vers `/` ne sont pas préchargés (`prefetch={false}`) : le préchargement ne passe pas par `proxy.ts` et afficherait l'accueil public à une personne connectée.
- Pages d'erreur (2026-12-19, demande du propriétaire : un dessin du métier, avec un peu d'humour). Mise en page commune `components/site/error-scene.tsx` (pastille du code, titre, ce qui s'est passé puis quoi faire, actions) ; dessins en SVG aux couleurs du thème, clair et sombre (`components/site/error-illustrations.tsx`), un seul mouvement par dessin, coupé si le mouvement est réduit (classes `error-*` de `globals.css`) :
  | Fichier | Cas | Dessin | Titre | Actions |
  |---|---|---|---|---|
  | `app/not-found.tsx` | 404 : adresse inconnue, ou page hors de l'espace de la personne (`proxy.ts` y renvoie aussi) | chambre froide ouverte, étagères vides, point d'interrogation | « Page introuvable » | Retour à l'accueil |
  | `app/error.tsx` | erreur hors des espaces | four qui fume | « Le four a surchauffé » (Erreur 500) | Réessayer, Retour à l'accueil |
  | `app/global-error.tsx` | erreur de la mise en page racine : remplace tout le document, charge ses propres styles, polices et thème (palette par défaut) | four qui fume | « Le four a surchauffé » | Réessayer, Retour à l'accueil |
  | `app/(restaurateur)/error.tsx`, `app/technicien/error.tsx` | API injoignable dans un espace | machine à café « Hors service », clé posée à côté | « Même nos machines ont besoin d'un technicien » / « Pour une fois, c'est nous qui sommes en panne » (Service indisponible) ; demandes ou informations conservées | Réessayer |
- Les vraies réponses 502, 503 et 504 (service Cloud Run arrêté, en démarrage ou saturé) sont produites par l'infrastructure de Google **avant** Next.js : ces pages ne s'y affichent pas. Les personnaliser demande un équilibreur de charge HTTPS devant Cloud Run, avec des réponses d'erreur personnalisées servies depuis un bucket (travail d'infrastructure, réservé à un humain).
- « Se déconnecter » : action serveur, `POST /v1/auth/logout`, cookies effacés (session, `kitchn_org` et `kitchn_establishment` : la personne suivante sur l'appareil n'hérite pas de l'espace choisi), retour à `/`.
- **S'appuie sur** : `../architecture/decisions/0004-authentification-sessions.md` (BFF, cookies `HttpOnly`), `../architecture/securite.md` (rôles et permissions).

## Principe
Le front a **trois espaces** et des pages communes. L'espace affiché ne dépend jamais d'un choix fait dans le navigateur : le **serveur Next.js** le déduit de ce que l'API renvoie pour l'utilisateur connecté. Masquer une page ou un bouton n'est pas une protection : l'API refuse de toute façon ce qui n'est pas permis (403 ou 404).

| Espace | Pour qui | Adresses | Condition |
|---|---|---|---|
| Restaurateur | membres d'une organisation cliente | sans préfixe : `/demandes`, `/equipements`, `/etablissements`, `/organisation` | organisation active de type `CUSTOMER` |
| Technicien | technicien (indépendant aujourd'hui, société plus tard) | `/technicien/...` | organisation active de type `TECHNICIAN` |
| Administration | équipe de la plateforme | `/admin/...` | au moins une permission **plateforme** ; second facteur vérifié pour la session |
| Commun | tout utilisateur connecté | `/compte`, `/notifications`, `/bienvenue`, `/choisir-un-espace` | session valide |
| Public | sans session | `/`, `/connexion`, `/inscription`, `/mot-de-passe-oublie`, `/reset-password`, `/verify-email` | aucune |

Les adresses `/demandes/{id}`, `/technicien/propositions/{id}` et `/technicien/affectations/{id}` sont déjà utilisées dans les notifications envoyées par l'API ; `/reset-password` et `/verify-email` dans les e-mails. Elles ne doivent pas changer.

## D'où vient l'information
À chaque requête d'une page connectée, le serveur Next.js lit (une seule fois par requête, avec `cache()` de React) :

| Appel API | Ce qu'on en tire |
|---|---|
| `GET /v1/me` | identité, adresse vérifiée ou non, documents légaux à accepter (`pending_legal_document_ids`) |
| `GET /v1/me/organizations` | chaque organisation : `id`, **`type`** (`CUSTOMER` ou `TECHNICIAN`), `status` (`ACTIVE`, `SUSPENDED`), **`role`**, **`permissions`** du membre |
| `GET /v1/me/permissions` | `platform` : permissions plateforme (vide pour un restaurateur ou un technicien) |
| `GET /v1/me/technician-profile` | seulement dans l'espace technicien : statut du dossier (`DRAFT`, `SUBMITTED`, `IN_REVIEW`, `CHANGES_REQUESTED`, `ACCEPTED`, `REFUSED`, `SUSPENDED`) |

Chaque espace connecté monte, sous son en-tête, le bandeau « Adresse e-mail non vérifiée » (`components/site/email-verification-banner.tsx`, `pages-communes.md`, P06) ; il pourra alors lire `email_verified` dans le contexte de session au lieu d'appeler l'API lui-même.

Ces données forment le **contexte de session** (`lib/session-context.ts`, côté serveur uniquement). Les composants clients ne reçoivent que ce dont ils ont besoin pour l'affichage, jamais les jetons.

## Organisation active
Un utilisateur peut appartenir à plusieurs organisations (par exemple un gérant de deux restaurants, ou une personne à la fois restaurateur et technicien). L'organisation sur laquelle il travaille est **l'organisation active** :
- elle est enregistrée dans un cookie `kitchn_org` (`HttpOnly`, `Secure`, `SameSite=Lax`), posé seulement par une action serveur (« Changer d'espace ») ;
- à chaque requête, le serveur vérifie qu'elle figure encore dans `GET /v1/me/organizations` (sinon le cookie est ignoré : membre retiré, organisation quittée) ;
- choix par défaut, dans l'ordre : le cookie s'il est valide ; sinon la seule organisation ; sinon la page `/choisir-un-espace` ; sans aucune organisation, la page `/bienvenue`.
- **codé** (2026-12-07) : le cookie est lu et revérifié une fois par requête par le contexte de session (`activeOrganizationId`) ; il est posé par « Ouvrir » (`/choisir-un-espace`) et « Rejoindre » (`/bienvenue`), effacé à la déconnexion. Règles dans `lib/session/spaces.ts` (`homeOf`, `spaceAccess`).
- dans un espace, l'organisation affichée est l'organisation active si elle est du type de l'espace, sinon la **seule** organisation de ce type (sans poser le cookie ni afficher de bandeau pour l'instant : `layout.tsx` ne peut pas écrire de cookie) ; s'il y en a plusieurs, `/choisir-un-espace?suite=<accueil de l'espace>`. Les routes `/bff` et les actions serveur suivent la même règle (`customerOrganization`, `getTechnicianContext`) et ne prennent jamais une organisation au hasard.

### Établissement courant (restaurateur)
Demande du propriétaire du 2026-12-23 : un restaurateur qui a plusieurs établissements travaille sur un seul à la fois, pour éviter toute confusion. **Codé** le 2026-12-23 (`lib/customer/current-establishment.ts`).
- Le menu du profil liste ses établissements, le courant coché ; un clic se place sur un autre (en ligne seulement). L'en-tête affiche son nom à la place de celui de l'organisation. Avec un seul établissement, rien ne change à l'écran.
- Cookie `kitchn_establishment` (`HttpOnly`, `Secure`, `SameSite=Lax`), posé seulement par l'action serveur `switchEstablishment` après lecture de l'établissement dans l'API ; c'est une préférence, jamais une autorisation : un identifiant absent de la liste renvoyée par l'API est ignoré. Par défaut, le premier de la liste.
- S'applique à « Équipements » (R10, R11) et aux distances des pièces détachées ; présélectionne l'établissement d'une nouvelle demande (R02). Demandes et finances restent celles de toute l'organisation. Limite : 100 établissements dans la liste.

**L'espace découle du type de l'organisation active** : `CUSTOMER` → espace restaurateur, `TECHNICIAN` → espace technicien. L'espace d'administration est indépendant de l'organisation active : il s'ouvre depuis le menu du compte quand `platform` n'est pas vide.

## Contrôle à l'entrée de chaque espace
Chaque espace a son `layout.tsx` (composant serveur) qui charge le contexte et décide :

| Cas | Comportement |
|---|---|
| Pas de session (ou session expirée sans renouvellement possible) | redirection vers `/connexion?suite=<adresse demandée>` |
| Documents légaux à accepter | redirection vers `/bienvenue` (étape d'acceptation), puis retour à l'accueil de l'espace (**codé** ; le `layout.tsx` ne connaît pas l'adresse exacte demandée) |
| Adresse de l'espace restaurateur alors que l'organisation active est technicienne (ou l'inverse) | si l'utilisateur a **une seule** organisation du bon type : elle devient active et un bandeau le signale ; s'il en a plusieurs : `/choisir-un-espace?suite=…` ; s'il n'en a aucune : page 404 de l'espace (« Cette page n'existe pas dans votre espace ») |
| Organisation active suspendue | pages en lecture seule, bandeau explicatif ; l'API refuse déjà les actions (`organization_suspended`) |
| Espace technicien, dossier pas encore accepté | seules les pages du dossier, des compétences, de la zone et des disponibilités sont ouvertes ; propositions et affectations redirigent vers `/technicien/dossier` avec un bandeau sur l'état du dossier |
| `/admin/...` sans permission plateforme | page 404 (on ne révèle pas l'existence de l'administration) |
| `/admin/...` avec permission, second facteur non vérifié pour la session | redirection vers `/admin/verification` (ou `/admin/securite` s'il n'est pas encore activé) |

Le premier contrôle (session) peut être fait plus tôt, dans le fichier de redirection global de Next.js (nommé `proxy.ts` dans cette version : vérifier dans `apps/web/node_modules/next/dist/docs/` avant de coder). Les contrôles qui demandent l'API restent dans les `layout.tsx`.

## Afficher un bouton ou non
Deux sources, toujours fournies par l'API, jamais recalculées par le front :
1. **`allowed_actions`** renvoyé avec la ressource, quand il existe : c'est la seule référence pour les boutons d'action sur cette ressource (il tient compte du statut, des délais, de la permission et de la suspension de l'organisation). Ressources qui le renvoient aujourd'hui : demande d'intervention, proposition, affectation, devis, équipement, entrée d'historique, dossier technicien et ses justificatifs, couverture du technicien.
2. Sinon, les **permissions** de l'organisation active (`GET /v1/me/organizations`) pour les boutons de création ou d'administration (« Nouvelle demande » avec `request.create`, « Inviter un membre » avec `organization.manage_members`…), et les permissions **plateforme** dans `/admin`.

Un bouton sans droit est **masqué**, pas grisé, sauf quand l'utilisateur doit comprendre pourquoi il ne peut pas agir (par exemple « Accepter » une proposition alors que le technicien est hors ligne) : dans ce cas, bouton désactivé et phrase d'explication.

Après une action refusée par l'API (droit retiré entre-temps, délai dépassé), la page affiche le message d'erreur de l'API (champ `detail`) et se recharge pour montrer l'état à jour.

## Navigation
- **En-tête commun** : logo (retour à l'accueil de l'espace), cloche des notifications (`GET /v1/me/notifications/unread-count`), menu du compte (profil, changer d'espace si plusieurs organisations, administration si permission plateforme, déconnexion).
- **Menu de l'espace restaurateur** (fait) : Accueil, Demandes, Équipements, en bas sur téléphone ; profil en haut à gauche, cloche en haut à droite. Établissements et Organisation viendront avec leurs pages.
- **Menu de l'espace technicien** : Propositions, Affectations, Mon dossier, Compétences et zone, Disponibilités ; interrupteur « En ligne / Hors ligne » visible en permanence.
- **Menu de l'administration** : seulement les rubriques dont l'utilisateur a la permission.
- Page d'accueil après connexion : `/accueil` (restaurateur), `/technicien/propositions` (technicien accepté) ou `/technicien/dossier` (dossier en cours), `/admin` (utilisateur sans organisation mais avec permission plateforme).

## Points à valider
1. Adresses de l'espace restaurateur **sans préfixe** (`/demandes`) plutôt que `/restaurateur/demandes` : déjà imposé par les liens des notifications ; à confirmer.
2. Un même compte peut-il être à la fois restaurateur et technicien ? L'API le permet ; le sélecteur d'espace le gère, mais le produit peut vouloir l'interdire.
3. Ton de l'interface : vouvoiement ou tutoiement (`kitchn-design`, à définir). Les textes de cette documentation utilisent le vouvoiement provisoirement.
