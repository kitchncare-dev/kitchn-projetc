# F02 : Comptes et authentification

- **Statut** : faite (API et écrans ; changement d'adresse e-mail non prévu par l'API). E-mails préparés par F12 ; envoi réel par SendGrid quand le domaine sera disponible (ADR 0010).
- **Issue(s)** : aucune (demande directe du propriétaire)
- **Dépend de** : F01
- **Utilisée par / prévue pour** : F03 (rôles, permissions), F04 (organisations et membres), F06 (suspension, MFA admin) et toutes les routes protégées

## Objectif
Un utilisateur crée son compte en acceptant les documents légaux en vigueur, se connecte, gère ses sessions (appareils) et son profil, et change son mot de passe. Toute route de l'API exige une session active, sauf les routes marquées publiques.

## Règles métier
- **Garde globale** : toute route exige `Authorization: Bearer <access_token>` d'une session active, sauf `@Public()`. La session et le statut du compte sont relus en base à chaque requête : une révocation ou une suspension prend effet immédiatement.
- **Jetons** (ADR 0004) : access token JWT HS256 de 10 minutes (`sub`, `sid`) ; refresh token opaque de 32 octets, stocké sous forme d'empreinte SHA-256, **renouvelé à chaque utilisation**.
- **Session** = famille de refresh tokens (`token_family_id`), identifiant exposé `session_id`. Expiration après 7 jours d'inactivité et au plus tard 30 jours après l'ouverture.
- **Réutilisation d'un refresh token déjà remplacé** : toute la session est révoquée (`refresh_token_reused`), sauf dans les **30 secondes** qui suivent son remplacement (`REFRESH_REUSE_GRACE_MS`) : deux requêtes parties en même temps (deux onglets, deux instances du front) présentent le même jeton ; la seconde reçoit alors un nouveau jeton dans la même session (celui que le client ne garde pas expire seul). Une session fermée entre-temps (déconnexion, révocation) n'en profite pas. La liste des sessions n'affiche qu'une ligne par session.
- **Mot de passe** (règle du 2026-12-10) : 8 à 128 caractères, dont **au moins un chiffre, une majuscule et un caractère spécial** (hors lettres, chiffres et espaces), exigée à l'inscription, à la réinitialisation et au changement de mot de passe (`apps/api/src/modules/auth/dto/credentials.ts`, message en français listant ce qui manque) ; les comptes existants gardent leur mot de passe et se connectent normalement. Haché en Argon2id. Connexion refusée avec le même message que le compte existe ou non (`invalid_credentials`, temps de réponse comparable). Un compte suspendu reçoit `account_suspended` (403).
- **Changement de mot de passe** : ancien mot de passe exigé ; toutes les **autres** sessions sont fermées.
- **Casse des prénoms et noms** (décision du propriétaire, 2026-12-18) : un prénom ou un nom saisi **tout en capitales ou tout en minuscules** reçoit une majuscule initiale à chaque partie (« NAHEL » → « Nahel », « jean-pierre » → « Jean-Pierre », « o'neil » → « O'Neil ») ; une casse mixte est gardée telle quelle (« McDonald », « de La Fontaine »). Espaces retirés autour et réduits à un seul. Appliqué par l'API à l'inscription et à la modification du profil (`apps/api/src/modules/users/person-name.ts`, seul point d'écriture : `UsersService`). Les comptes existants ne sont pas modifiés : leur nom est normalisé à la prochaine modification du profil. Les noms d'organisation et d'établissement ne sont pas concernés (une enseigne peut s'écrire en capitales).
- **Inscription** : les versions en vigueur des CGU et de la politique de confidentialité doivent être acceptées (`legal_acceptance_required`) ; adresse unique sans tenir compte de la casse (`email_taken`, 409). **Adresse e-mail sans distinction de casse** (2026-12-10) : `Jean@gmail.com` et `jean@gmail.com` sont le même compte. L'API retire les espaces autour et met l'adresse en minuscules à l'inscription, à la connexion, à la demande de réinitialisation et à l'invitation d'un membre ; la colonne `citext` compare aussi sans casse les adresses déjà enregistrées.
- **Documents légaux** : une version « 0-provisoire » de chaque document est créée par la migration (décision du propriétaire du 2026-12-01). Publier une nouvelle version = migration qui insère la ligne ; `GET /v1/me` renvoie alors les documents à accepter (`pending_legal_document_ids`).
- **Limitation des tentatives** : 10 par minute (variable `AUTH_RATE_LIMIT`) par adresse e-mail visée sur l'inscription et la connexion, par utilisateur sur le changement de mot de passe ; compteurs en mémoire par instance (Redis plus tard). Pas de limitation par adresse IP tant que le BFF ne transmet pas l'adresse du client.
- **Clé de signature** : variable `JWT_SECRET` (au moins 32 caractères, Secret Manager). Obligatoire sur Cloud Run (`ENV` = `dev` ou `prod`) : l'API refuse de démarrer sans elle.
- **Réinitialisation du mot de passe (F02b)** : `POST /v1/auth/password-reset/request` répond toujours 202, que le compte existe ou non (pas d'énumération). Pour un compte actif, il crée un jeton aléatoire de 32 octets, valable **30 minutes**, à usage unique, stocké sous forme d'empreinte SHA-256 ; une nouvelle demande rend caducs les jetons précédents. `POST /v1/auth/password-reset/confirm` définit le nouveau mot de passe, consomme le jeton (`invalid_reset_token`, 400, sinon) et **ferme toutes les sessions** du compte.
- **Envoi de l'e-mail** : interface `PasswordResetNotifier`, implémentée par `MailPasswordResetNotifier` (F12) : lien `/reset-password?token=…` déposé dans la file des e-mails, envoyé par SendGrid (ADR 0010). Le jeton n'apparaît jamais dans les journaux.
- **Vérification de l'adresse e-mail** (F12) : lien `/verify-email?token=…` envoyé à l'inscription et sur demande (`/v1/auth/email-verification/request`, 409 `email_already_verified`) ; jeton de 48 heures, usage unique, empreinte stockée avec l'adresse visée ; `/confirm` positionne `email_verified_at` (`invalid_verification_token`, 400). Détails : `F12-notifications.md`.
- **Photo de profil** (demande du propriétaire, 2026-12-24) : facultative, une image, vue de la personne seule ; rangée dans une de ses organisations actives. Un technicien garde celle de son dossier (F10), qui passe avant.
- **Données personnelles** : l'adresse IP n'est pas enregistrée pour l'instant (elle serait celle du BFF) ; l'agent utilisateur est tronqué à 500 caractères. Le front transmet celui du **navigateur de la personne** à la connexion, à l'inscription et au renouvellement (`apps/web/lib/api/browser-headers.ts`, 2026-12-23) : il sert à nommer les appareils de « Mon compte ». Les sessions ouvertes avant prennent leur nom à leur prochain renouvellement.

## Données concernées
Tables `users`, `auth_sessions`, `legal_documents`, `user_legal_acceptances` et extension `citext` (migration `f02_accounts_sessions`). Voir `../architecture/modele-donnees.md`.
Droits de `app_runtime` : `SELECT, INSERT, UPDATE` sur `users` et `auth_sessions` ; `SELECT` sur `legal_documents` ; `SELECT, INSERT` sur `user_legal_acceptances`. Aucun `DELETE`.

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| POST | `/v1/auth/register` | Créer un compte et ouvrir une session | faite |
| POST | `/v1/auth/login` | Se connecter | faite |
| POST | `/v1/auth/refresh` | Renouveler les jetons | faite |
| POST | `/v1/auth/logout` | Fermer la session courante | faite |
| POST | `/v1/auth/logout-all` | Fermer toutes ses sessions | faite |
| GET | `/v1/auth/sessions` | Lister ses sessions actives | faite |
| DELETE | `/v1/auth/sessions/{id}` | Révoquer une session | faite |
| POST | `/v1/me/password` | Changer son mot de passe | faite |
| GET | `/v1/me` | Son profil et les documents légaux à accepter | faite |
| PATCH | `/v1/me` | Modifier son profil | faite |
| PUT, DELETE, GET | `/v1/me/photo` | Sa photo de profil | faite |
| GET | `/v1/legal-documents/current` | Documents légaux en vigueur | faite |
| POST | `/v1/me/legal-acceptances` | Accepter des documents légaux | faite |
| POST | `/v1/auth/email-verification/request` et `/confirm` | Vérification de l'adresse e-mail | faite (F12) |
| POST | `/v1/auth/password-reset/request` | Demander un lien de réinitialisation | faite (e-mail envoyé, F12) |
| POST | `/v1/auth/password-reset/confirm` | Définir un nouveau mot de passe avec le jeton | faite |

## Écrans
| Écran | Route du front | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Connexion (P02) | `/connexion` (`../web/pages-communes.md`) | faite : envoi en cours, erreurs (identifiants, suspension, limitation, API injoignable), succès (cookies puis redirection) |
| Inscription restaurateur (P03) | `/inscription`, `/inscription/restaurateur` | faite : chargement des documents légaux (squelette), erreurs par champ et générales, échec partiel repris, succès (écran de confirmation) |
| Inscription technicien (P03) | `/inscription/technicien` | faite (voir F10) |
| Mot de passe oublié, nouveau mot de passe (P04, P05) | `/mot-de-passe-oublie`, `/reset-password` | faite : envoi en cours, erreurs sous le champ (adresse, mot de passe, limitation, API injoignable), lien absent ou expiré (écran dédié), succès (message identique que le compte existe ou non ; mot de passe changé) |
| Vérification de l'adresse (P06) et bandeau « Adresse e-mail non vérifiée » | `/verify-email` ; bandeau prêt, à monter dans chaque espace connecté | faite : vérification en cours, lien incomplet, invalide ou déjà utilisé (avec contrôle de `GET /v1/me`), API injoignable avec « Réessayer », succès ; nouveau lien depuis la page ou le bandeau (202, 409, 429, session expirée) |
| Compte (P12) | `/compte`, `/technicien/compte`, `/admin/compte` (page commune) | faite : squelette, erreurs par champ et générales, hors ligne (boutons désactivés, explication), succès (confirmation, page relue) ; profil, adresse e-mail, affichage, mot de passe, appareils, second facteur (administration) |

## Critères d'acceptation
- [x] Inscription, connexion, profil, sessions, déconnexion, changement de mot de passe et acceptation des documents légaux couverts par des tests e2e sur PostgreSQL.
- [x] Réutilisation d'un refresh token remplacé : session entière révoquée, access token refusé.
- [x] Renouvellements simultanés avec le même refresh token (moins de 30 s) : acceptés, session conservée (test e2e).
- [x] Message identique pour un compte inconnu et un mauvais mot de passe.
- [x] Champs inconnus refusés (422), mot de passe jamais renvoyé.
- [x] `app_runtime` sans `DELETE` ni `TRUNCATE` sur les tables de F02 (test e2e).
- [x] Secret `jwt-secret` et variable `JWT_SECRET` sur `my-api` (Terraform, ajoutés avec F06 lot 3).
- [x] Réinitialisation du mot de passe : jeton haché, usage unique, 30 minutes, ancien jeton caduc, sessions fermées (tests e2e).
- [x] Envoi réel de l'e-mail de réinitialisation (`MailPasswordResetNotifier`, F12, ADR 0010).
- [x] Vérification de l'adresse e-mail (`email_verification_tokens`, F12).

## Ce qu'il faut prévoir pour les fonctionnalités liées
- F03 ajoutera `@RequirePermission(...)` à côté de la garde d'authentification (contexte `AuthContext` : `userId`, `sessionId`), et `GET /v1/me` renverra les rôles.
- F04 ajoutera les organisations de l'utilisateur à `GET /v1/me`.
- F06 suspend un compte en passant `users.status` à `SUSPENDED` (avec `suspended_at`) puis en révoquant ses sessions : la garde refuse alors toute requête.
- La vérification d'adresse créera `email_verification_tokens` sur le modèle de `password_reset_tokens`.
- Le module d'e-mail implémentera `PasswordResetNotifier` (lien vers une page du front qui appelle `/confirm`).
