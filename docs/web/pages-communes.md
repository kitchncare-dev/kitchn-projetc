# Pages publiques et communes

Règles d'affichage des espaces et des boutons : `espaces.md`. Toutes les pages sont **à faire**.
Colonnes des tableaux de boutons : **Affiché si** (condition, toujours fournie par l'API), **Action** (appel fait par le serveur Next.js), **Ensuite** (ce que voit l'utilisateur après succès).

## Pages publiques (sans session)

### P01 `/` : accueil
- **But** : expliquer en deux phrases ce que fait la plateforme et mener à la connexion ou à l'inscription. Connecté : redirection vers l'accueil de son espace.
- **Fonctionnalités** : aucune (page d'entrée).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Se connecter | toujours | lien | `/connexion` |
| Créer un compte | toujours | lien | `/inscription` |

### P02 `/connexion` : connexion (F02, F06)
- **Champs** : adresse e-mail, mot de passe.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Se connecter | toujours | `POST /v1/auth/login` ; jetons posés en cookies `HttpOnly` par Next.js | adresse `suite` si présente, sinon accueil de l'espace (`espaces.md`) |
| Mot de passe oublié | toujours | lien | `/mot-de-passe-oublie` |
| Créer un compte | toujours | lien | `/inscription` |

Erreurs à prévoir : identifiants invalides, compte suspendu, trop de tentatives (limitation de débit).

### P03 `/inscription` : création de compte (F02)
- **Données** : `GET /v1/legal-documents/current` (CGU et politique de confidentialité à accepter).
- **Champs** : prénom, nom, adresse e-mail, mot de passe, acceptation des documents légaux.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Créer mon compte | documents cochés | `POST /v1/auth/register`, puis connexion | `/bienvenue` ; e-mail de vérification envoyé |

### P04 `/mot-de-passe-oublie` (F02)
| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Recevoir un lien | toujours | `POST /v1/auth/password-reset/request` | même message que l'adresse existe ou non |

### P05 `/reset-password?token=…` : nouveau mot de passe (F02 ; adresse fixée par l'e-mail de l'API)
| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer le mot de passe | jeton présent | `POST /v1/auth/password-reset/confirm` | `/connexion` avec confirmation (toutes les sessions sont fermées) |

### P06 `/verify-email?token=…` : vérification de l'adresse (F02, F12 ; adresse fixée par l'e-mail de l'API)
- Appelle `POST /v1/auth/email-verification/confirm` à l'ouverture ; affiche le succès ou le lien expiré.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Renvoyer un lien | lien expiré et utilisateur connecté | `POST /v1/auth/email-verification/request` | message « lien envoyé » |

## Pages communes (connecté)

### P10 `/bienvenue` : premiers pas (F02, F04, F10)
Affichée tant que l'utilisateur n'a aucune organisation, ou s'il a des documents légaux à accepter.
- **Données** : `GET /v1/me` (`pending_legal_document_ids`), `GET /v1/legal-documents/current`, `GET /v1/me/invitations`.
- **Étapes** : (1) accepter les nouveaux documents légaux s'il y en a ; (2) invitations en attente ; (3) choix du profil.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Accepter | documents à accepter | `POST /v1/me/legal-acceptances` | étape suivante, ou retour à l'adresse demandée |
| Rejoindre (par invitation) | invitation en attente | `POST /v1/invitations/{id}/accept` | l'organisation devient active ; accueil de son espace |
| Refuser (par invitation) | invitation en attente | `POST /v1/invitations/{id}/decline` | invitation retirée de la liste |
| Je suis restaurateur | aucune organisation | formulaire : raison sociale (obligatoire), nom commercial, SIRET, adresse ; `POST /v1/organizations` (type `CUSTOMER`) | `/etablissements/nouveau` (premier établissement) |
| Je suis technicien | aucun profil technicien | lien | `/technicien/inscription` |

### P11 `/choisir-un-espace` : sélecteur d'organisation (F04)
- **Données** : `GET /v1/me/organizations` (nom, type, rôle, statut).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Ouvrir (par organisation) | toujours | action serveur : cookie `kitchn_org` | accueil de l'espace correspondant, ou adresse `suite` |
| Administration | permissions plateforme | lien | `/admin` |

### P12 `/compte` : mon compte (F02, F06)
- **Données** : `GET /v1/me`, `GET /v1/auth/sessions`, `GET /v1/auth/mfa` (si permission plateforme).
- **Sections** : profil, adresse e-mail, mot de passe, appareils connectés, second facteur (administration).

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| Enregistrer (profil : prénom, nom, téléphone) | toujours | `PATCH /v1/me` | confirmation |
| Renvoyer l'e-mail de vérification | adresse non vérifiée | `POST /v1/auth/email-verification/request` | message « lien envoyé » |
| Changer le mot de passe | toujours | `POST /v1/me/password` | confirmation |
| Déconnecter (par appareil) | session autre que l'actuelle | `DELETE /v1/auth/sessions/{id}` | ligne retirée |
| Déconnecter tous les appareils | toujours | `POST /v1/auth/logout-all` | `/connexion` |
| Se déconnecter | toujours (aussi dans le menu du compte) | `POST /v1/auth/logout`, cookies effacés | `/connexion` |

### P13 `/notifications` : centre de notifications (F12)
- **Données** : `GET /v1/me/notifications` (paginé), compteur `GET /v1/me/notifications/unread-count` dans la cloche de l'en-tête (toutes les pages connectées).
- Chaque notification porte un `link` : le clic ouvre la page (`/demandes/{id}`, `/technicien/propositions/{id}`, `/technicien/affectations/{id}`) et la marque lue.

| Bouton | Affiché si | Action | Ensuite |
|---|---|---|---|
| (clic sur une notification) | toujours | `POST /v1/me/notifications/{id}/read` | page du lien |
| Tout marquer comme lu | notifications non lues | `POST /v1/me/notifications/read-all` | compteur à zéro |

Prévu : préférences par canal (`/compte/notifications`, routes `GET` / `PUT /v1/me/notification-preferences`, API à faire).
