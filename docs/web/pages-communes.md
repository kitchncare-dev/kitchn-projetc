# Pages publiques et communes

Règles d'affichage des espaces et des boutons : `espaces.md`. **Faites** : P01 (accueil) et P02 (connexion), le 2026-12-05 ; P03 (inscription restaurateur, puis inscription technicien), P04 et P05 (mot de passe oublié, nouveau mot de passe), P06 (vérification de l'adresse), le 2026-12-05 ; P07 (nous contacter), le 2026-12-18 ; P10 (premiers pas) et P11 (choix de l'espace), le 2026-12-07. Les autres pages sont **à faire**.
Colonnes des tableaux de boutons : **Affiché si** (condition, toujours fournie par l'API), **Action** (appel fait par le serveur Next.js), **Ensuite** (ce que voit l'utilisateur après succès).

## Pages publiques (sans session)

### P01 `/` : accueil
- **But** : expliquer en deux phrases ce que fait la plateforme et mener à la connexion ou à l'inscription. Connecté : redirection par `proxy.ts` (**fait**) vers l'accueil de l'espace de l'organisation active (`/technicien` ou `/accueil`), vers `/choisir-un-espace` s'il faut choisir, ou vers `/bienvenue` sans organisation (`espaces.md`). Sans session, aucun appel à l'API : la page reste statique.
- **Fonctionnalités** : aucune (page d'entrée).
- **Statut** : faite (`apps/web/app/page.tsx`), page statique ; la redirection d'une personne connectée est faite par `proxy.ts`.
- **Contenu** : titre, phrase d'explication, deux boutons ; un « bon d'intervention » qui montre les étapes réelles d'une demande (F13 à F15), sans heure par étape ni phrase d'explication, avec une seule durée en pied (« 1 h 30 depuis l'envoi de la demande ») ; quand le bon devient visible, chaque étape s'allume en cuivre à son tour (environ 1 s par étape) puis passe à l'encre, le filet se trace jusqu'à la suivante, et « Devis reçu » reste en cuivre (`components/site/intervention-ticket.tsx`, styles dans `globals.css`, état final direct si le mouvement est réduit). Pas de mention « Exemple » ni « exemple fictif » (décision du propriétaire, 2026-12-08) ; ce que le restaurateur sait avant et pendant l'intervention, en questions et réponses en fil de conversation (`components/site/faq.tsx`, une réponse ouverte à la fois, flèches haut et bas entre les questions, mouvement coupé si le système le demande) ; une bande pour les techniciens. Chaque affirmation correspond à une règle des fiches F09 à F15 : la modifier si une règle change.
- **Équipements** (2026-12-24, demande du propriétaire) : sous l'ouverture, la ligne de cuisine dessinée (`components/site/kitchen-line.tsx`), puis « Du four à la chambre froide », quinze familles d'équipements avec leur pictogramme et « Un autre appareil ? Vous le décrivez vous-même. ». Liste écrite dans la page (elle reste statique), sans lien.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Se connecter (en-tête, ouverture, pied de page) | toujours | lien | `/connexion` |
| Créer un compte | toujours | lien | `/inscription` |
| Proposer mes services (bande des techniciens) | toujours | lien | `/inscription/technicien` |
| Nous contacter (bande « Une question avant de commencer ? », pied de page) | toujours | lien | `/contact` (P07) |

### P02 `/connexion` : connexion (F02, F06)
- **Mise en page** (2026-12-18, d'après un modèle fourni par le propriétaire, adapté à la charte) : carte centrée (`rounded-xl`, niveau 1) avec la marque, le titre « Se connecter », une phrase (« Accédez à vos demandes, missions et devis. »), les champs, le message d'erreur sous les champs, un filet, le bouton cuivre, puis « Pas encore de compte ? Créer un compte ». Sous la carte : « Un seul compte, que vous soyez restaurateur ou technicien », lien vers P07. Du modèle, ne sont pas repris le fond sombre et les dégradés, les avatars et le nombre d'utilisateurs (faux contenus interdits) ni le bouton « Continuer avec Google » : aucune connexion par un compte Google sans ADR validé et identifiant OAuth créé (voir `decisions/`).
- **Champs** : adresse e-mail, mot de passe (bouton « Afficher le mot de passe »).
- **Statut** : faite (`apps/web/app/(public)/connexion/`) : action serveur `login`, client de l'API côté serveur `lib/api/server.ts`, cookies `lib/session/cookies.ts`.
- **Cookies** (ADR 0004) : `kitchn_access` (durée `expires_in` renvoyée par l'API) et `kitchn_refresh` (30 jours), `HttpOnly`, `Secure`, `SameSite=Lax`, chemin `/`. Le renouvellement (`POST /v1/auth/refresh`) reste à faire avec le client authentifié.
- **Adresse de retour** : `suite` n'est suivie que si c'est un chemin du site (`lib/safe-redirect.ts` : pas d'autre origine, pas de `//`). Sans `suite`, retour à `/` tant que les accueils des espaces ne sont pas codés.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Se connecter | toujours | `POST /v1/auth/login` ; jetons posés en cookies `HttpOnly` par Next.js | adresse `suite` si présente, sinon accueil de l'espace (`espaces.md`) |
| Mot de passe oublié | toujours | lien | `/mot-de-passe-oublie` |
| Créer un compte | toujours | lien | `/inscription` |

Erreurs (message sous les champs, annoncé aux lecteurs d'écran, adresse saisie conservée) :

| Cas | Réponse de l'API | Message |
|---|---|---|
| Champ vide | (pas d'appel) | « Saisissez votre adresse e-mail et votre mot de passe. » |
| Identifiants invalides | 401 `invalid_credentials`, 422 | « Adresse e-mail ou mot de passe incorrect. Vérifiez votre saisie ou réinitialisez votre mot de passe. » |
| Compte suspendu | `account_suspended` | « Ce compte est suspendu : la connexion n'est pas possible pour le moment. » |
| Trop de tentatives | 429 | « Trop de tentatives pour ce compte. Patientez quelques minutes, puis réessayez. » |
| API injoignable ou autre erreur | réseau, 5xx | « Le service ne répond pas pour le moment. Réessayez dans quelques instants. » |

### P03 `/inscription` : création de compte (F02, F04)
Le restaurateur et le technicien n'ont **pas le même formulaire** (décision du propriétaire, 2026-12-05). `/inscription` est le choix du profil ; chaque profil a sa page.

#### `/inscription` : choix du profil
- **Statut** : faite (`apps/web/app/(public)/inscription/page.tsx`), page statique. Deux lignes, chacune un lien : Restaurateur (`/inscription/restaurateur`), Technicien (`/inscription/technicien`).

#### `/inscription/restaurateur` : inscription d'un restaurateur
- **Statut** : faite (`apps/web/app/(public)/inscription/restaurateur/`).
- **Parcours en trois étapes** sur la même page (mobile d'abord : formulaires courts), avec indicateur « Étape n sur 3 » :
  1. **Vous** : prénom, nom, adresse e-mail, téléphone (facultatif), mot de passe (8 caractères au moins, dont un chiffre, une majuscule et un caractère spécial) dans le champ animé `components/ui/new-password-field.tsx` (2026-12-08) : points qui se changent en caractères quand on affiche le mot de passe, œil qui s'ouvre et se ferme, jauge de robustesse sous le champ (« Trop faible » tant que la règle de l'API n'est pas respectée, puis « Correct », « Bon », « Solide » selon la longueur). Même champ pour l'inscription technicien ; la connexion, la réinitialisation et « Mon compte » gardent le champ simple.
  2. **Votre entreprise** : raison sociale (obligatoire), nom commercial (facultatif), SIRET (facultatif, 14 chiffres ; le champ ne garde que les chiffres, 14 au plus, espaces d'un copier-coller retirés).
  3. **Votre établissement** : nom (pré-rempli avec le nom commercial ou la raison sociale), **type de lieu** (liste obligatoire : restaurant, bar ou café, hôtel, cantine scolaire, cantine d'entreprise, restauration en établissement de santé, dark kitchen, traiteur, boulangerie, autre ; 2026-12-10), adresse, complément (facultatif), code postal (5 chiffres), ville, **consignes pour trouver le lieu** (facultatif, exemples : « se présenter à l'accueil », « monter au 3e étage », « dark kitchen : porte de service ») ; case d'acceptation des CGU et de la politique de confidentialité.
- **Données** : `GET /v1/legal-documents/current`, lu à chaque visite (bloc en `Suspense`, squelette pendant le chargement ; message si l'API ne répond pas : l'inscription est alors impossible). Les identifiants des versions affichées sont envoyés seulement si la case est cochée.
- **Contrôles dans le navigateur** : seulement la forme des champs (obligatoire, longueur, format), à « Continuer » ; une erreur affichée s'efface dès que la saisie est correcte. L'API reste seule juge : ses refus (422 par champ, `email_taken`, `siret_taken`, documents légaux changés) s'affichent sous le champ concerné et ramènent à son étape.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Continuer | étapes 1 et 2 | contrôle de forme des champs de l'étape | étape suivante |
| Retour | étapes 2 et 3 | — | étape précédente (saisie conservée) |
| Créer mon compte | étape 3 | action serveur `signupCustomer` : (1) `POST /v1/auth/register`, jetons en cookies `HttpOnly` ; (2) `POST /v1/organizations` (`type: CUSTOMER`) ; (3) `POST /v1/organizations/{id}/establishments` | écran « Votre compte est créé » (e-mail de vérification envoyé par l'API), bouton « Accéder à mon espace » vers `/demandes` |
| Terminer l'inscription | après un échec de (2) ou (3) | reprend à l'appel qui a échoué, avec le jeton de la session : le compte (et l'entreprise) ne sont jamais créés deux fois | idem |

- **Échec partiel** : si le compte est créé mais pas l'entreprise ou l'établissement, le message le dit (« Votre compte est créé. Corrigez… ») et les champs déjà enregistrés passent en lecture seule. Session expirée entre-temps : message invitant à se connecter pour terminer ; après connexion, une personne sans organisation arrive sur `/bienvenue` (P10), qui reprend le même formulaire à l'étape de l'entreprise.
- **À prévoir** : `/demandes` (R01) n'existe pas encore ; adresse du siège de l'entreprise et forme juridique non demandées (facultatives dans l'API ; à ajouter si la facturation, F17, les exige).

#### `/inscription/technicien` : inscription d'un technicien indépendant (F02, F10)
- **Statut** : faite (`apps/web/app/(public)/inscription/technicien/`). Couvre, pour un nouveau visiteur, ce que T01 prévoit pour un compte existant, et le premier dépôt des justificatifs de T02.
- **Parcours en trois étapes**, indicateur « Étape n sur 3 » :
  1. **Vous** : prénom, nom, adresse e-mail, téléphone (facultatif, repris comme téléphone professionnel du dossier), mot de passe.
  2. **Votre entreprise** : SIRET (obligatoire, 14 chiffres, saisie limitée à 14 chiffres, clé de contrôle vérifiée dans le navigateur comme dans l'API), raison sociale (pour une entreprise individuelle : prénom et nom), nom commercial, adresse, complément, code postal, ville, présentation (facultative, 2 000 caractères au plus) ; case d'acceptation des CGU et de la politique de confidentialité.
  3. **Vos justificatifs** : une ligne par type actif (`GET /v1/technician-document-types`), « Pièces exigées » (compteur « n sur N ») puis « Pièces facultatives ». Par pièce : fichier (photo ou PDF, 10 Mo au plus, contrôlé avant l'envoi), date d'expiration si le type l'exige ; une fois déposée : nom du fichier, « Déposé, en attente de vérification », date d'expiration, bouton « Retirer ».
- **Sélecteur de fichier** : le champ natif reste dans la page (clavier, lecteurs d'écran) mais visuellement remplacé par un cadre en français (« Choisir un fichier », nom du fichier choisi) : le texte du champ natif suit la langue du navigateur.
- **Session** : le jeton d'accès dure 10 minutes ; chaque action de l'étape 3 le renouvelle au besoin avec le jeton de rafraîchissement (`POST /v1/auth/refresh`), côté serveur Next.js. Les actions serveur acceptent 11 Mo (`experimental.serverActions.bodySizeLimit`).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Continuer | étape 1 | contrôle de forme des champs | étape 2 |
| Retour | étape 2 | — | étape 1 (saisie conservée) |
| Créer mon compte | étape 2 | action serveur `signupTechnician` : (1) `POST /v1/auth/register`, jetons en cookies `HttpOnly` ; (2) `POST /v1/me/technician-profile` | étape 3 |
| Enregistrer mon entreprise | étape 2, compte déjà créé (échec de (2)) | reprend à (2) avec la session ; `technician_profile_exists` vaut succès | étape 3 |
| Choisir un fichier (par pièce ; dépôt immédiat, ou dès que la date d'expiration exigée est donnée) | pièce non déposée | `POST /v1/me/technician-profile/documents` (multipart : `file`, `document_type`, `expires_on`) | pièce listée « en attente de vérification » |
| Croix « Retirer » (par pièce) | pièce déposée | `POST /v1/me/technician-profile/documents/{id}/archive` | la ligne revient au dépôt |
| Envoyer mon dossier | étape 3 | `POST /v1/me/technician-profile/submit` | « Votre dossier est envoyé » (vérification par l'administration, lien de vérification de l'adresse e-mail) ; si `incomplete_profile` : liste des pièces manquantes (libellés des types, jamais de code), chaque ligne concernée signalée ; la liste se met à jour à chaque dépôt |

- **Erreurs** : `email_taken` (étape 1), `invalid_siret` et `siret_taken` (sous le SIRET), `file_too_large`, `unsupported_file_type`, `expiry_date_required`, `document_expired` (sous la pièce), `document_locked` (au retrait). L'écran ne promet aucun e-mail sur la décision de l'administration : cette notification n'existe pas encore (F12).
- **Reprise** : un dossier non envoyé se reprend depuis `/technicien/dossier` (T02, **faite**) : après connexion, l'accueil y mène.

### P04 `/mot-de-passe-oublie` (F02)
- **Statut** : faite (`apps/web/app/(public)/mot-de-passe-oublie/`), page statique. Lien « Mot de passe oublié » depuis P02.
- **Champ** : adresse e-mail (forme vérifiée dans le navigateur et par l'action serveur).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Recevoir un lien | toujours | `POST /v1/auth/password-reset/request` | « Consultez votre messagerie » : même message que l'adresse existe ou non (« Si un compte existe… »), lien valable 30 minutes et à usage unique |
| refaites une demande | après l'envoi | — | retour au formulaire, adresse conservée |

- **Erreurs** : adresse mal formée (422), trop de demandes (429), API indisponible ; affichées sous le champ.

### P05 `/reset-password?token=…` : nouveau mot de passe (F02 ; adresse fixée par l'e-mail de l'API)
- **Statut** : faite (`apps/web/app/(public)/reset-password/`). Jeton lu dans l'adresse côté navigateur (bloc en `Suspense`) ; page non indexée et sans `Referer`, pour ne pas transmettre le jeton.
- **Champ** : nouveau mot de passe (8 à 128 caractères, dont un chiffre, une majuscule et un caractère spécial ; bouton « Afficher »).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer le mot de passe | jeton présent | `POST /v1/auth/password-reset/confirm` | « Votre mot de passe est changé » (toutes les sessions sont fermées), bouton « Se connecter » vers `/connexion` |
| Recevoir un nouveau lien | jeton absent, ou refusé (`invalid_reset_token`, expiré ou déjà utilisé) | lien | `/mot-de-passe-oublie` |

### P06 `/verify-email?token=…` : vérification de l'adresse (F02, F12 ; adresse fixée par l'e-mail de l'API)
- **Statut** : faite (`apps/web/app/(public)/verify-email/`). Page non indexée et sans `Referer` (jeton dans l'adresse).
- **Confirmation dans le navigateur**, une fois la page affichée (action serveur `confirmEmail`, `POST /v1/auth/email-verification/confirm`), **jamais au rendu serveur** : un prérendu ou l'analyseur de liens d'une messagerie consommerait le lien, à usage unique.
- **Résultats** : « Votre adresse est vérifiée » ; « Ce lien est incomplet » (pas de jeton) ; « Ce lien n'est plus valable » (`invalid_verification_token`). Lien refusé avec une session ouverte : `GET /v1/me` ; si l'adresse est déjà vérifiée (rechargement, second clic), « Votre adresse est déjà vérifiée ». API injoignable ou limitation : message et bouton « Réessayer ».

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Continuer | adresse vérifiée | lien | `/` |
| Renvoyer le lien | lien refusé, personne connectée | `POST /v1/auth/email-verification/request` | « Un nouveau lien a été demandé » ; `email_already_verified` : « déjà vérifiée » ; 429 ; session expirée : lien vers `/connexion` |
| Connectez-vous | lien refusé, personne non connectée | lien | `/connexion` (le bandeau de l'espace propose ensuite un nouveau lien) |

#### Bandeau « Adresse e-mail non vérifiée »
- **Statut** : fait (`apps/web/components/site/email-verification-banner.tsx`), composant serveur à placer dans un `<Suspense fallback={null}>`.
- **Affiché si** : session ouverte et `GET /v1/me` renvoie `email_verified: false`. Sans jeton d'accès valable, ou si l'API ne répond pas, rien n'est affiché (un rendu serveur ne peut pas renouveler la session).
- **Contenu** (court, `direction-artistique.md` règle 4, 2026-12-07) : « E-mail non vérifié », bouton « Renvoyer » (même action que P06, messages courts : « Lien envoyé »…) et bouton « Masquer pendant 3 jours ». Masqué, le bandeau disparaît tout de suite et revient trois jours plus tard : cookie `kitchn_email_banner` (`HttpOnly`, 3 jours) qui porte l'identifiant du compte, pour ne pas le masquer à une autre personne connectée sur le même appareil (`lib/auth/email-banner.ts`).
- **Où** : uniquement dans les espaces connectés, sous leur en-tête (`espaces.md`) ; jamais sur l'accueil public `/`, qui redirige une personne connectée vers son espace (P01). Monté dans les espaces restaurateur et technicien.

### P07 `/contact` : nous contacter (F06, 2026-12-18)
- **But** : écrire à l'équipe sans compte. Page statique (hors du `matcher` de `proxy.ts`), liens depuis l'accueil (bande « Une question avant de commencer ? »), le pied de page des pages publiques et P02.
- **Statut** : faite (`apps/web/app/(public)/contact/`) : action serveur `sendContactMessage`, contrôles partagés avec le formulaire (`validation.ts`).
- **Champs** : nom (120 caractères), adresse e-mail (« Nous vous répondrons à cette adresse. »), objet (150), message (10 à 5 000). Erreurs sous chaque champ à l'envoi, effacées à la saisie ; le premier champ en erreur prend le focus.
- **Après l'envoi** : « Message envoyé », rappel de l'adresse de réponse, lien « Écrire un autre message ». Le message arrive dans la rubrique A55 de l'administration ; la réponse se fait par e-mail, hors de l'application.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Envoyer le message | toujours | `POST /v1/contact-messages` (sans compte) | « Message envoyé » |

| Cas | Réponse de l'API | Message |
|---|---|---|
| Champ vide ou mal formé | (pas d'appel), 422 | sous le champ concerné |
| Trop d'envois | 429 (même limite que la connexion, par adresse e-mail) | « Trop d'envois rapprochés. Patientez quelques minutes, puis réessayez. » |
| API injoignable ou autre erreur | réseau, 5xx | « Le service ne répond pas pour le moment. Réessayez dans quelques instants. » |

## Pages communes (connecté)

### P10 `/bienvenue` : premiers pas (F02, F04, F10)
Affichée tant que l'utilisateur n'a aucune organisation, ou s'il a des documents légaux à accepter.
- **Statut** : faite le 2026-12-07 (`apps/web/app/(commun)/bienvenue/`), avec ses deux sous-pages `/bienvenue/restaurateur` et `/bienvenue/technicien`. En-tête réduit (logo, nom, « Se déconnecter ») : aucun espace n'est encore ouvert. Une session suffit ; `proxy.ts` la renouvelle comme pour les espaces.
- **Données** : `GET /v1/me` (`pending_legal_document_ids`), `GET /v1/legal-documents/current` (titre, version, lien), `GET /v1/me/invitations`. Lues à chaque visite, rien n'est gardé sur l'appareil.
- **Étapes** : (1) accepter les nouveaux documents légaux s'il y en a, seule étape à l'écran tant qu'elle n'est pas faite ; (2) invitations en attente ; (3) choix du profil. Une personne qui a déjà une organisation voit seulement ses invitations en attente (« Invitations en attente », sans choix du profil) ; sans invitation, elle est renvoyée à l'adresse `suite`, ou à `/` (accueil de son espace). Aucun lien ne mène encore un membre à `/bienvenue` : l'API n'envoie pas d'e-mail ni de notification d'invitation pour l'instant.
- **Adresse de retour** : `?suite=` (chemin du site uniquement, `lib/safe-redirect.ts`). Les espaces y renvoient avec leur accueil (`/bienvenue?suite=/accueil`).
- **Hors ligne** (ADR 0013) : toutes les actions engagent la personne ou préviennent quelqu'un ; elles se confirment en ligne. Sans réseau, les boutons sont désactivés avec « Connexion nécessaire pour … ».
- **États** : squelette au chargement ; API indisponible pour les documents ou les invitations : message et « Réessayer » (le choix du profil reste possible) ; refus de l'API affiché sous la ligne concernée ; « Invitation refusée » en notification.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Accepter | documents à accepter | `POST /v1/me/legal-acceptances` (les versions affichées) | étape suivante, ou retour à l'adresse `suite` |
| Rejoindre (par invitation) | invitation en attente, adresse e-mail vérifiée (sinon boutons désactivés et « Renvoyer le lien ») | `POST /v1/invitations/{id}/accept`, puis `GET /v1/me/organizations` pour le type | cookie `kitchn_org` posé : l'organisation devient active ; accueil de son espace |
| Refuser (par invitation) | invitation en attente, adresse e-mail vérifiée | `POST /v1/invitations/{id}/decline` | invitation retirée de la liste tout de suite (remise si l'API refuse) |
| Je suis restaurateur | aucune organisation | lien | `/bienvenue/restaurateur` |
| Je suis technicien | aucune organisation (**écart** : la fiche prévoyait « aucun profil technicien » ; un restaurateur ne peut donc pas encore devenir aussi technicien depuis l'interface) | lien | `/bienvenue/technicien` |

- **`/bienvenue/restaurateur`** : le formulaire de l'inscription restaurateur (P03), qui commence à l'étape de l'entreprise (compte déjà créé) : raison sociale, nom commercial, SIRET, puis premier établissement (nom, adresse avec suggestions ; adresse introuvable refusée sous le champ, 2026-12-18, ADR 0017). Appels : `POST /v1/organizations` (type `CUSTOMER`), `POST /v1/organizations/{id}/establishments`. Le premier établissement est demandé ici, pour que l'espace soit utilisable tout de suite ; les suivants se créent dans `/etablissements/nouveau` (R21). Ensuite : « Accéder à mon espace ».
- **`/bienvenue/technicien`** : le formulaire de l'inscription technicien (P03), qui commence à l'étape de l'entreprise : `POST /v1/me/technician-profile`, puis l'étape des justificatifs. Remplace le lien vers `/technicien/inscription` (T01), qui ne peut pas exister dans l'espace technicien : cet espace demande déjà une organisation technicienne.

### P11 `/choisir-un-espace` : sélecteur d'organisation (F04)
- **Statut** : faite le 2026-12-07 (`apps/web/app/(commun)/choisir-un-espace/`). Ouverte par `/` (plusieurs organisations sans choix), par un espace qui a plusieurs organisations possibles (`?suite=`), et par « Changer d'espace » dans le menu du profil (affiché avec au moins deux organisations).
- **Données** : `GET /v1/me/organizations` (nom, type, rôle, statut), déjà lu par le contexte de session. Une ligne par organisation : nom, espace, rôle, pastille « Suspendue » (consultation seulement) et « Espace actuel ».
- **Hors ligne** : « Ouvrir » se confirme en ligne (bouton désactivé, « Connexion nécessaire pour changer d'espace »).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Ouvrir (par organisation) | toujours | action serveur : l'identifiant est revérifié dans `GET /v1/me/organizations`, puis cookie `kitchn_org` | adresse `suite` si elle appartient à l'espace ouvert, sinon accueil de cet espace |
| Administration | permissions plateforme | lien | `/admin` (**à faire** avec l'espace d'administration, A01) |

### P12 `/compte` : mon compte (F02, F06)
- **Audit mobile (2026-12-18)** : « Se déconnecter » est une ligne (icône et libellé), plus une carte entière ; le téléphone est affiché par paires (« 06 12 34 56 78 », « +33 6 12 34 56 78 », `lib/phone.ts` : seuls des espaces sont ajoutés, acceptés par l'API).
- **Statut** : faite dans les trois espaces : restaurateur `/compte` (2026-12-08), technicien `/technicien/compte` et administration `/admin/compte` (2026-12-23). Page commune `apps/web/components/account/`, actions `lib/account/account-actions.ts`, ouverte depuis le menu du profil (et depuis `/technicien/profil`). En ligne seulement (actions de sécurité du compte). Sections : profil (prénom, nom, téléphone), adresse e-mail (vérifiée ou non, « Renvoyer le lien »), mot de passe (ancien exigé, confirmation ; les autres appareils sont déconnectés), appareils connectés (nom tiré du navigateur, « Déconnecter » sauf cet appareil, « Déconnecter tous les appareils » confirmé en deux temps : l'appareil efface ensuite ses données et revient à `/connexion`), « Se déconnecter ». Second facteur (administration seulement) : lien vers `/admin/securite`.
- **Photo de profil (2026-12-24, demande du propriétaire)** : section « Photo de profil » après « Profil » (`components/account/photo-section.tsx`, la même que dans `/technicien/profil`) : ajouter, remplacer, retirer. Un restaurateur l'enregistre sur son compte (`/v1/me/photo`) et est seul à la voir ; un technicien, sur son dossier (vue des restaurateurs servis). Elle remplace les initiales en haut à gauche de tous les écrans des trois espaces (`has_photo` de `GET /v1/me`, image par `/bff/compte/photo`). Section absente pour une personne sans organisation (équipe de la plateforme) : un fichier appartient toujours à une organisation.
- **Affichage, mode sombre (2026-12-18, demande du propriétaire)** : section « Affichage » de `/compte`, avant « Mot de passe », et le même sélecteur dans le **menu du profil** (commun aux espaces restaurateur, technicien et administration ; `components/ui/color-scheme-switch.tsx`). Trois choix en pilules, sans texte pour les deux premiers (demande du propriétaire, 2026-12-23 ; libellés gardés pour les lecteurs d'écran) : soleil (clair), lune étoilée (sombre), « Auto » (**par défaut** : suit le réglage de l'appareil, et le suit en direct). Le choix est **propre à l'appareil** (`localStorage`, clé `kitchn-theme`), sans appel à l'API ; il s'applique à tout le site, pages publiques comprises. Un petit script dans `<head>` (`lib/theme/color-scheme.ts`) pose la classe `dark` sur `<html>` avant l'affichage, donc sans éclair blanc ; les couleurs viennent des variables sombres déjà définies dans `globals.css` pour chaque palette. Les autres onglets ouverts suivent le changement. **Couleurs du thème sombre** (reprises le 2026-12-18 à la demande du propriétaire : « garder du blanc et du noir », rouge et orange seulement sur quelques lignes et objets) : boutons, liens, sélection et pastille d'une action attendue en blanc cassé (`--primary`) ; la couleur de la palette (cuivre) ne reste que dans `--brand` : points de la carte, point de la pastille d'action, lignes d'alerte de « Mes demandes » ; pastilles « Urgente », « Annulée », « Aucun technicien disponible » en gris avec seulement le point rouge ; liens soulignés en permanence. Le thème clair est inchangé. La section 1 de la skill `kitchn-design` (colonne « Sombre » de `--primary` et `--accent`) est à mettre à jour par un humain.
- **Données** : `GET /v1/me`, `GET /v1/auth/sessions`, `GET /v1/auth/mfa` (si permission plateforme).
- **Sections** : profil, photo de profil, adresse e-mail, mot de passe, appareils connectés, second facteur (administration).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer (profil : prénom, nom, téléphone) | toujours | `PATCH /v1/me` | confirmation |
| Renvoyer l'e-mail de vérification | adresse non vérifiée | `POST /v1/auth/email-verification/request` (composant `ResendVerification`, déjà fait) | message « lien envoyé » |
| Changer le mot de passe | toujours | `POST /v1/me/password` | confirmation |
| Déconnecter (par appareil) | session autre que l'actuelle | `DELETE /v1/auth/sessions/{id}` | ligne retirée |
| Déconnecter tous les appareils | toujours | `POST /v1/auth/logout-all` | `/connexion` |
| Se déconnecter | toujours (aussi dans le menu du compte) | `POST /v1/auth/logout`, cookies effacés | `/connexion` |

### P13 `/notifications` : centre de notifications (F12)
- **Statut** : faite (restaurateur `apps/web/app/(restaurateur)/notifications/`, 2026-12-07 ; technicien `apps/web/app/technicien/notifications/`). **Suppression** (2026-12-10) : bouton corbeille rond à droite de chaque notification (« Supprimer la notification : … »), et « Supprimer les lues » (ou « Tout supprimer » quand tout est lu) hors du filtre « Non lues ». La notification disparaît aussitôt ; l'API l'efface définitivement 2 jours après (F12).
- **Données** : `GET /v1/me/notifications` (paginé, 20 par page ; filtre « Non lues » `?non-lues=1`, API `unread_only`), compteur `GET /v1/me/notifications/unread-count` dans la cloche de l'en-tête (toutes les pages connectées).
- Chaque notification porte un `link` : le clic ouvre la page (`/demandes/{id}`, `/technicien/propositions/{id}`, `/technicien/affectations/{id}`) et la marque lue. Seul un lien interne (commençant par `/`) est suivi ; une notification sans lien se marque lue au clic, sans changer de page.
- **Hors ligne** (ADR 0013) : liste dans le cache client (`GET /bff/notifications`, compteur `GET /bff/notifications/non-lues`) ; marquer comme lu est une action **en file**, discrète (sans toast) : la notification et la cloche changent tout de suite et l'envoi part au retour du réseau, sans retenir la navigation.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| (clic sur une notification) | toujours | en file : `POST /v1/me/notifications/{id}/read` | page du lien |
| Tout marquer comme lu | notifications non lues | en file : `POST /v1/me/notifications/read-all` | compteur à zéro, toast de confirmation |
| Supprimer (corbeille) | toujours | en file : `DELETE /v1/me/notifications/{id}` | ligne retirée, toast « Notification supprimée. » |
| Supprimer les lues / Tout supprimer | filtre « Toutes », au moins une lue | en file : `DELETE /v1/me/notifications?read_only=true` (ou sans paramètre si tout est lu) | lignes retirées, toast |

Prévu : préférences par canal (`/compte/notifications`, routes `GET` / `PUT /v1/me/notification-preferences`, API à faire).

## Composants communs

### Lecteur de médias et compression des photos (2026-12-21, demande du propriétaire)
- **But** : ouvrir une photo ou un document joint **dans le site**, en plein écran, au lieu d'un nouvel onglet sur l'adresse du stockage. Sur le modèle du lecteur de Twitter.
- **Statut** : fait (`apps/web/components/media/`, `apps/web/lib/media.ts`, `apps/web/lib/photo-compression.ts`).
- **Où** : pièces jointes d'une demande (R03, T13), photos d'intervention (rapport R03/T13 et saisie T13, avec le bouton rond « Retirer » sur la vignette), photos des messages (F22), photo pour trouver le lieu (R21, T13), documents d'équipement (R12), justificatifs (A21).
- **Affichage** : photos et vidéos en grille de vignettes carrées (3 colonnes sur mobile, 4 sur ordinateur), documents en lignes ; une image qui ne se charge pas (fichier expiré ou retiré) devient une vignette grise barrée.
- **Lecteur** : fond sombre opaque (thème sombre quel que soit le thème choisi), nom du fichier et « n sur N » en haut, bouton Fermer.
  - Mobile : glisser à gauche ou à droite pour changer de média, vers le bas pour fermer ; pincer ou toucher deux fois pour zoomer, puis glisser pour se déplacer (l'image ne sort jamais du cadre).
  - Ordinateur : flèches du clavier, Échap, `+` et `-`, molette et pincement du pavé tactile (la page elle-même ne zoome pas), boutons Zoomer / Dézoomer, flèches Précédent / Suivant.
  - PDF : affiché dans un cadre sur ordinateur ; sur téléphone (pas de PDF dans un cadre), bouton « Ouvrir le fichier » vers le lecteur du téléphone. Format non affichable (HEIC hors Safari…) : message et bouton « Ouvrir le fichier ».
  - Les médias voisins sont chargés d'avance.
- **Service des fichiers** : les routes `/bff/…` des fichiers ne redirigent plus vers le lien temporaire du stockage : elles lisent le fichier et le renvoient (`relayStoredFile`, `lib/bff/server.ts`), L'adresse du stockage n'apparaît jamais. Un fichier désigné par son identifiant (pièce jointe, photo d'intervention ou de message, document d'équipement) ne change jamais : il est gardé 5 minutes en cache privé (`private, max-age=300`, navigateur seulement), pour qu'un aller-retour dans le lecteur ne le retélécharge pas ; c'est la seule exception à la règle « réponses du BFF jamais mises en cache » (ADR 0013). La photo de profil et la photo d'accès (même adresse après un remplacement) et les justificatifs (sensibles) restent `no-store`.
- **Prendre en direct ou choisir** (2026-12-25, demande du propriétaire) : partout où l'on ajoute une photo, une vidéo ou un document, un écran tactile propose « Prendre une photo » (ou « Filmer une vidéo », durée maximale rappelée) et « Choisir dans la galerie ou les fichiers ». À la souris, le choix de fichier s'ouvre directement. Composant commun `components/ui/media-picker.tsx` : deux champs, car `capture` ouvre l'appareil photo sans la galerie, et sans `capture` certains téléphones Android n'ouvrent que la galerie. Caméra avant pour la photo de profil, arrière ailleurs. Seul l'import CSV des pièces garde un champ de fichier simple.
- **Compression avant l'envoi** (décision du propriétaire) : WebP qualité 0,9, plus grand côté ramené à 3000 px, dans le navigateur, avant l'envoi ; pendant la préparation, « Préparation de la photo… » s'affiche et l'envoi attend (nouvelle demande, messagerie), ou l'indicateur d'envoi la couvre (autres champs). Jamais d'agrandissement ; image déjà petite (moins de 3000 px et moins de 1 Mo) envoyée telle quelle ; orientation de l'appareil photo appliquée ; métadonnées (position GPS comprise) non recopiées. Si le navigateur ne produit pas de WebP (certains Safari), JPEG qualité 0,9. Si la photo ne peut pas être décodée (HEIC hors Safari) ou si le résultat n'est pas plus léger, l'original part ; un HEIC décodé est toujours converti, pour s'afficher hors de Safari. Les PDF ne sont pas touchés. Appliquée à tous les champs d'envoi de photo **sauf les justificatifs du technicien**, gardés tels quels.
- **Média expiré** (rétention, ADR 0025) : 7 jours après la clôture ou l'annulation de la demande, pièces jointes, photos des messages et du compte rendu sont effacées ; l'API les signale (`expired: true`). La vignette devient une case inerte « Média expiré » (document : ligne grisée « · expiré »), sans requête, et le média n'entre plus dans le lecteur.
- **Limite connue** : les vignettes des photos chargent le fichier entier (pas de version réduite côté API) ; une miniature générée à l'envoi demanderait un changement de schéma. Les vidéos, elles, ont une image d'aperçu.

### Vidéos (2026-12-21, demande du propriétaire, ADR 0026)
- **Où** : nouvelle demande (R02 : « Ajouter une vidéo », 3 au plus, dans les 10 pièces jointes ; section « Photos et vidéos ») et messagerie (F22 : bouton « Vidéo » à côté de « Photo »). Pas ailleurs (décision du propriétaire). Bouton affiché seulement si l'API accepte les vidéos (`/v1/me/media-capabilities`).
- **Avant l'envoi** : format (MP4, MOV, WebM, MKV), taille (500 Mo) et **durée (45 secondes)** lus par le navigateur ; une vidéo trop longue est **réduite à ses 45 premières secondes** dans le navigateur (2026-12-28, demande du propriétaire), et c'est dit avant l'envoi : « Vidéo trop longue : seules les 45 premières secondes seront envoyées. ». Découpe sans réencodage, donc sans perte (`lib/video-cut.ts`, bibliothèque `mediabunny`, chargée seulement dans ce cas). Si le navigateur n'y arrive pas, la vidéo part entière et la conversion la coupe. La taille est contrôlée après la découpe.
- **Envoi** : toujours en ligne, jamais mis en file hors ligne (trop lourde, ADR 0013) ; hors ligne, le bouton est inactif et une demande avec vidéo ne se garde pas sur l'appareil (message). Dépôt direct au stockage depuis le navigateur (`lib/video-upload.ts`, actions `lib/video-actions.ts`), avec la progression (« Envoi de la vidéo : 45 % », ou dans la bulle du message).
- **Affichage** : vignette « Vidéo en préparation » (quelques minutes) ou « Vidéo illisible », inerte et hors du lecteur ; une fois prête, image d'aperçu, bouton lecture et durée (« 0:32 ») ; le lecteur plein écran la lit avec les commandes du navigateur. Aucune vidéo n'est téléchargée avant la lecture (seul l'aperçu).
- **Service** : la route `/bff/…` d'une vidéo (`?video=1`) redirige vers le lien signé d'une heure (lecture par plages et avance rapide directement au stockage), sans afficher l'adresse ; l'aperçu (`?variant=poster`) est relayé comme une photo (`storedMediaResponse`, `lib/bff/server.ts`).
