# AGENTS.md : application iPhone

Règles générales : `CLAUDE.md` à la racine. Choix techniques : `docs/architecture/decisions/0029-application-ios-native.md`. Fonctionnalité : `docs/fonctionnalites/F30-applications-mobiles.md`.

## Versions
Xcode 26 et SDK iOS 26 (exigé par l'App Store), Swift 6 avec contrôle strict de la concurrence, **iOS 18 au minimum**. iPhone, portrait. Aucune dépendance externe.

## Organisation
| Dossier | Contenu |
|---|---|
| `KitchnCore/` | Paquet Swift : appels à l'API, modèles, état des écrans. **Toute la logique est ici**, testée sans simulateur |
| `Kitchn/` | Vues SwiftUI et point d'entrée. Une vue affiche un état et relaie une action, elle ne calcule rien |
| `KitchnUITests/` | Parcours XCUITest |
| `Config/` | Adresse de l'API (`Kitchn.xcconfig`), `Info.plist` |

Les dossiers `Kitchn/` et `KitchnUITests/` sont **synchronisés** : un fichier créé dedans entre tout seul dans la cible. Ne modifie `project.pbxproj` que pour un réglage du projet.

## Écrire du code
- Un écran : une classe `@MainActor @Observable` dans `KitchnCore`, avec un `enum State` (chargement, vide, contenu, échec), et une vue qui en couvre tous les cas. Modèle : `AppSession` et `RootView`. Un écran qui se relit suit `RequestList` et `RequestListView`. Un formulaire suit `SignInForm` et `SignInView`, avec les éléments de `FormParts.swift`.
- Une route : une fonction de `APIClient`, dans une extension par domaine (`APIClient+Account.swift`), erreurs en `APIError`. Une action qui ne doit pas se répéter porte une `key` (`Idempotency-Key`), gardée d'un essai à l'autre (`NewRequestForm`). `send` ajoute le jeton et le renouvelle ; `sessionEnded` ramène à la connexion par `AppSession.end()`. Lis d'abord le contrôleur et le DTO dans `apps/api`.
- Un champ JSON en `snake_case` se relie par des `CodingKeys` explicites. Un statut inconnu ne doit pas faire planter l'application.
- Couleurs : seulement celles de `Assets.xcassets` (`.paper`, `.ink`, `.inkMuted`, `.danger`, et l'accent, cuivre). Mêmes rôles que sur le site, sombre compris.
- Composants iOS natifs, texte dynamique, zones d'appui de 44 pt, libellés VoiceOver. Français, vouvoiement, aucun emoji.
- Icônes (SF Symbols) avec parcimonie : une action qui engage ou un rendez-vous, jamais chaque ligne, toujours à côté du texte. Une idée garde la même : `clock` planifier et rendez-vous, `wrench.and.screwdriver` réparer, `star` avis, `bubble.left.and.bubble.right` messages, `arrow.clockwise` relancer.
- Pas de `!` ni de `try!`. `fatalError` seulement pour une erreur de configuration au démarrage.

## Tester
- **Swift Testing** pour la logique : un `HTTPTransport` simulé, jamais le réseau. Couvre aussi le refus de l'API et la coupure.
- **XCUITest** pour un parcours entier : réponses simulées dans `FakeAPI.swift` (un scénario par valeur de `KITCHN_FAKE_API`), données inventées, une capture par écran important. La PR montre seulement celles qui diffèrent de `dev` : garde un nom stable, et des données et dates fixes. Nom en minuscules, chiffres et tirets, précédé de son rang sur deux chiffres (`07-compte`).

## Commandes (depuis la racine du dépôt)
```bash
bash apps/ios/scripts/verify.sh lint
bash apps/ios/scripts/verify.sh test
bash apps/ios/scripts/verify.sh ui
```
`build` compile seulement, `format` met en forme. Les captures sont dans `apps/ios/build/captures/`, les journaux dans `apps/ios/build/*.log`.
