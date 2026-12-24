# Front web (`apps/web`) : plan du site

Ce dossier décrit **toutes les pages** du front, ce que chacune affiche, et pour **chaque bouton** : quand il est affiché, quelle route de l'API il appelle et ce qui se passe ensuite. Il sert de cahier des charges pour coder les écrans ; le design suit `identite-visuelle.md` et `direction-artistique.md`.

- **Statut** : rédigé le 2026-12-05, à valider. Pages codées : P01 (accueil), P02 (connexion), P03 (choix du profil, inscriptions restaurateur et technicien), P04 et P05 (mot de passe oublié), P06 (vérification de l'adresse, bandeau « non vérifiée »), T02 (dossier technicien, accueil de l'espace technicien) ; les autres sont à faire.
- Toutes les règles métier restent dans l'API : le front affiche ce que l'API renvoie (`allowed_actions`, permissions) et relaie les actions, il ne décide rien.

| Fichier | Contenu |
|---|---|
| `identite-visuelle.md` | **Identité « Le fronton et la touche »** (2026-12-23) : couleurs, polices, formes, composants, composition, contrôle avant livraison |
| `direction-artistique.md` | **Règles du propriétaire** : mobile d'abord, épuré (ni dégradé ni abus de cartes), aucun emoji, direction artistique anti-« effet IA », contrôle avant livraison |
| `espaces.md` | **Comment le front choisit l'espace** (restaurateur, technicien, administration), organisation active, contrôles à l'entrée, règle d'affichage des boutons, navigation |
| `pages-communes.md` | Pages publiques (connexion, inscription, mot de passe) et communes (premiers pas, choix de l'espace, compte, notifications) |
| `pages-restaurateur.md` | Demandes d'intervention, équipements, établissements, organisation |
| `pages-technicien.md` | Inscription et dossier, compétences, zone, disponibilités, propositions, missions sur place (arrivée, diagnostic, devis) |
| `pages-admin.md` | Second facteur, comptes, organisations, rôles, journal, techniciens, catalogue, paramètres |

## Plan du site

| N° | Adresse | Page | Fonctionnalités | API |
|---|---|---|---|---|
| **Public** | | | | |
| P01 | `/` | Accueil (**faite**) | — | — |
| P02 | `/connexion` | Connexion (**faite**) | F02, F06 | faite |
| P03 | `/inscription`, `/inscription/restaurateur`, `/inscription/technicien` | Choix du profil, inscriptions restaurateur et technicien (**faites**) | F02, F04, F10 | faite |
| P04 | `/mot-de-passe-oublie` | Mot de passe oublié | F02 | faite |
| P05 | `/reset-password` | Nouveau mot de passe (lien de l'e-mail) | F02 | faite |
| P06 | `/verify-email` | Vérification de l'adresse (lien de l'e-mail) | F02, F12 | faite |
| **Commun (connecté)** | | | | |
| P10 | `/bienvenue` | Premiers pas : documents légaux, invitations, choix du profil (**faite**) | F02, F04, F10 | faite |
| P11 | `/choisir-un-espace` | Choix de l'organisation active (**faite**) | F04 | faite |
| P12 | `/compte` | Profil, mot de passe, appareils, second facteur | F02, F06 | faite |
| P13 | `/notifications` | Centre de notifications (et cloche de l'en-tête) | F12 | faite |
| **Restaurateur** | | | | |
| R01 | `/demandes` | Liste des demandes (accueil) | F13 | faite |
| R02 | `/demandes/nouvelle` | Nouvelle demande, frais estimés | F13 | faite |
| R03 | `/demandes/{id}` | Suivi : recherche, relance, technicien, diagnostic, devis | F13, F14, F15 | faite |
| R10 | `/equipements` | Parc d'équipements | F08 | faite |
| R11 | `/equipements/nouveau` | Ajout d'équipements | F07, F08 | faite |
| R12 | `/equipements/{id}` | Fiche : documents, historique, déplacement, archivage | F08, F09 | faite |
| R20 | `/etablissements` | Liste des établissements | F04 | faite |
| R21 | `/etablissements/nouveau`, `/etablissements/{id}` | Fiche, bibliothèques, accès des membres | F04, F08 | faite |
| R30 | `/organisation` | Informations, membres, invitations, droits délégués | F04, F08 | faite |
| **Technicien** | | | | |
| T01 | `/technicien/inscription` | Devenir technicien | F10 | faite |
| T02 | `/technicien/dossier` | Dossier et justificatifs | F10 | faite |
| T03 | `/technicien/competences` | Compétences | F11 | faite |
| T04 | `/technicien/zone` | Zone d'intervention | F11 | faite |
| T05 | `/technicien/disponibilites` | Horaires et absences | F11 | faite |
| T10 | `/technicien/propositions` | Propositions reçues (accueil), interrupteur en ligne | F14 | faite |
| T11 | `/technicien/propositions/{id}` | Accepter ou décliner | F14 | faite |
| T12 | `/technicien/affectations` | Mes missions | F14 | faite |
| T13 | `/technicien/affectations/{id}` | Mission : trajet, arrivée, diagnostic, devis | F14, F15 | faite (désistement à faire) |
| **Administration** | | | | |
| A01, A02 | `/admin/securite`, `/admin/verification` | Second facteur | F06 | faite |
| A03 | `/admin` | Accueil | — | — |
| A10, A11 | `/admin/utilisateurs[/{id}]` | Comptes, suspension, rôles | F03, F06 | faite |
| A12, A13 | `/admin/organisations[/{id}]` | Organisations, suspension | F06 | faite |
| A14 | `/admin/roles` | Rôles et permissions | F03 | faite |
| A15 | `/admin/journal` | Journal d'audit | F05 | faite |
| A20, A21 | `/admin/techniciens[/{id}]` | Instruction des dossiers | F10, F11 | faite |
| A22 | `/admin/justificatifs` | Types de justificatifs | F10 | faite |
| A30 à A32 | `/admin/catalogue/...` | Catégories, types, caractéristiques, marques | F07, F08 | faite |
| A40 | `/admin/tarifs` | Barème des frais de déplacement | F13 | faite |
| A41 | `/admin/diffusion` | Paramètres de diffusion et d'arrivée | F14 | faite |
| A42 | `/admin/devis` | Délais des devis | F15 | faite |

**Pages prévues plus tard** (API à faire) : intervention et compte rendu (F16), paiements et factures (F17), rendez-vous planifiés (F18), bibliothèques partagées (F19), QR codes et export (F20), messagerie (F22), avis (F23), litiges (F24), abonnements (F25), rappels d'entretien (F27), lecture des factures (F28), indicateurs (F29). Elles seront ajoutées ici avec leur fonctionnalité.

## Organisation du code (prévue)
```
apps/web/app/
├── page.tsx                     accueil public (P01)
├── fonts/                       polices auto-hébergées (Archivo resserrée, IBM Plex Sans)
├── (public)/                    connexion, inscription, mot de passe, vérification
├── (commun)/                    bienvenue, choisir-un-espace (compte et notifications : dans chaque espace)
├── (restaurateur)/              demandes, equipements, etablissements, organisation  (adresses sans préfixe)
├── (technicien)/technicien/     espace technicien
├── (admin)/admin/               espace administration
└── api/health/                  santé du front (ne pas modifier)
apps/web/lib/
├── api/server.ts                client unique de l'API, côté serveur (API_URL ; jetons et renouvellement à ajouter)
├── session/cookies.ts           cookies de session HttpOnly (ADR 0004)
├── safe-redirect.ts             contrôle de l'adresse de retour `suite`
└── session-context.ts           contexte de session : organisations, permissions, organisation active (à faire)
apps/web/components/
├── site/site-chrome.tsx         en-tête et pied de page des pages publiques
└── ui/                          composants du système de design (liste dans `identite-visuelle.md`, « Où trouver quoi »)
```
Les dossiers entre parenthèses sont des groupes de routes Next.js : ils n'apparaissent pas dans l'adresse. À vérifier dans la documentation de Next.js 16 fournie avec le paquet avant de coder (`apps/web/AGENTS.md`).

## Règles pour tenir ce dossier à jour
- Une page ajoutée ou modifiée met à jour, dans la même PR, ce dossier **et** le tableau « Écrans » de la fiche de la fonctionnalité (statut : à faire, en cours, faite).
- Une page ne décrit pas de règle métier : elle renvoie à la fiche de la fonctionnalité.
- Un bouton dont l'API n'existe pas encore est marqué « API à faire ».
