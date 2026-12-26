# F30 : Applications iOS et Android

- **Statut** : en cours (iPhone : connexion et compte ; Android non commencé)
- **Issue(s)** : aucune (demande directe du propriétaire, 2026-12-24)
- **Dépend de** : parcours P1 stabilisés (F02, F13 à F16), F12 (notifications), F22 (messagerie)
- **Utilisée par / prévue pour** : aucune

## Objectif
Les utilisateurs font sur iPhone, dans une application native, ce qu'ils font sur le site, et sont prévenus même quand l'application est fermée.

## Règles métier
- Celles de l'API, sans exception : l'application affiche `allowed_actions` et relaie.
- À trancher par le propriétaire :
  - **première version** : technicien seul (proposé), ou les deux espaces ? L'administration reste sur le site (proposé) ;
  - identifiant définitif de l'application (`dev.kitchn.app` est provisoire) et nom de société du compte Apple Developer ;
  - inscription dans l'application, ou connexion seule au début ?

## Données concernées
Aucune table nouvelle pour le socle. `auth_sessions.device_type` accepte déjà `IOS`. Les notifications push demanderont une table des appareils (ADR à écrire).

## Routes API
| Méthode | Route | Rôle | Statut |
|---|---|---|---|
| POST | `/v1/auth/login` | Se connecter (`device.type` : `IOS`) | faite (F02) |
| POST | `/v1/auth/refresh` | Renouveler la session | faite (F02) |
| POST | `/v1/auth/logout` | Se déconnecter | faite (F02) |
| POST | `/v1/auth/password-reset/request` | Recevoir un lien ; il s'ouvre sur le site | faite (F02) |
| GET | `/v1/me`, `/v1/me/organizations` | Profil et organisations | faites (F02) |
| POST | `/v1/me/password` | Remplacer un mot de passe provisoire | faite (F02) |

## Écrans
| Écran | Emplacement | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Connexion | `apps/ios/Kitchn/SignInView.swift` | oui (vide : sans objet) |
| Mot de passe oublié | `PasswordResetView.swift` | oui (vide : sans objet) |
| Premier mot de passe | `FirstPasswordView.swift` | oui (vide : sans objet) |
| Compte | `AccountView.swift` ; chargement et échec dans `RootView.swift` | oui |

## Session
- Une coupure laisse la session ouverte ; seul un refus de l'API (jeton expiré ou révoqué, compte suspendu) ramène à la connexion, avec la raison.
- Des appels simultanés partagent un seul renouvellement : un jeton présenté deux fois ferme la session.
- **Limite connue** : si la réponse d'un renouvellement se perd (réseau coupé à ce moment-là) et que l'application réessaie plus de 30 secondes après, l'API y voit une réutilisation et la personne doit se reconnecter. À revoir côté API si cela arrive sur le terrain.
- Après une réinstallation, l'application repart déconnectée (le trousseau survit à la suppression).

## Découpage proposé
| Lot | Contenu |
|---|---|
| F30a | Socle, tests, `ci-ios`, agent (fait) |
| F30b | Connexion, trousseau, renouvellement de la session, déconnexion (fait) |
| F30c | Technicien : accueil, propositions, acceptation |
| F30d | Mission : trajet, arrivée, diagnostic, devis, compte rendu |
| F30e | Messagerie, photos |
| F30f | Notifications push (ADR APNs, API et application) |
| F30g | TestFlight, puis App Store : signature, icône, fiche de confidentialité |

L'App Store exige qu'un compte créé dans l'application puisse y être supprimé : à prévoir si l'inscription y est proposée.

## Critères d'acceptation
- [ ] L'application se compile et ses parcours passent dans `ci-ios`
- [x] La logique est testée sans réseau : connexion, renouvellement, coupure, refus, session révoquée, réponse illisible
- [ ] Les captures s'affichent dans la PR

## Ce qu'il faut prévoir pour les fonctionnalités liées
Toute nouvelle route garde ses champs existants : une version installée de l'application continue de les lire.
