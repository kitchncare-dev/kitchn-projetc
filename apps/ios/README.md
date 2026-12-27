# Application iPhone

Application native (Swift, SwiftUI) qui utilise la même API que le site. Pour l'instant : connexion, mot de passe oublié, premier mot de passe, compte et, pour un restaurateur, ses demandes : création avec photos, suivi, annulation, relance.

## Sans Mac
Chaque PR qui touche `apps/ios` lance `ci-ios` sur une machine macOS de GitHub : style, tests, compilation, parcours. Les captures d'écran s'affichent dans un commentaire de la PR ; les journaux sont dans l'archive **captures-ios** de l'exécution.

## Avec un Mac
Ouvrir `Kitchn.xcodeproj` avec Xcode 26, choisir un iPhone simulé, lancer. L'application appelle `http://localhost:8080` ; pour une autre adresse, créer `Config/Local.xcconfig` :
```
KITCHN_API_URL = https:/$()/adresse-de-l-api
```

## Reste à fixer avant TestFlight
Identifiant de l'application (`dev.kitchn.app` est provisoire), icône, compte Apple Developer : voir F30.
