# F30 : Applications iOS et Android

- **Statut** : en cours (iPhone : socle qui se lance et joint l'API ; Android non commencé)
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
| GET | `/version` | Premier écran : l'API répond-elle ? | faite (F00) |

## Écrans
| Écran | Emplacement | États gérés (chargement, vide, erreur, succès) |
|---|---|---|
| Accueil provisoire | `apps/ios/Kitchn/HomeView.swift` | oui (vide : sans objet) |

## Découpage proposé
| Lot | Contenu |
|---|---|
| F30a | Socle, tests, `ci-ios`, agent (fait) |
| F30b | Connexion, trousseau, renouvellement de la session, déconnexion |
| F30c | Technicien : accueil, propositions, acceptation |
| F30d | Mission : trajet, arrivée, diagnostic, devis, compte rendu |
| F30e | Messagerie, photos |
| F30f | Notifications push (ADR APNs, API et application) |
| F30g | TestFlight, puis App Store : signature, icône, fiche de confidentialité |

L'App Store exige qu'un compte créé dans l'application puisse y être supprimé : à prévoir si l'inscription y est proposée.

## Critères d'acceptation
- [ ] L'application se compile et ses parcours passent dans `ci-ios`
- [x] La logique du socle est testée sans réseau : service disponible, coupure, refus, réponse illisible

## Ce qu'il faut prévoir pour les fonctionnalités liées
Toute nouvelle route garde ses champs existants : une version installée de l'application continue de les lire.
