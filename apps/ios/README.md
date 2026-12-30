# Application iPhone

Application native (Swift, SwiftUI) qui utilise la même API que le site et en reprend l'identité visuelle. Pour l'instant : connexion, mot de passe oublié, premier mot de passe, compte et, pour un restaurateur, ses demandes : création avec photos, suivi, annulation, relance, diagnostic, réponse au devis, messagerie, compte rendu, prix final et avis ; ses équipements : liste, fiche, ajout, photos, historique, déplacement. Pour un technicien : état en ligne, propositions et missions, du départ (position partagée pendant le trajet) à la clôture : rapport, devis, intervention, photos, compte rendu et historique, avec la messagerie, son dossier et ses justificatifs, ses horaires, ses absences, sa zone, ses compétences, ses avis, son équipe et la répartition des demandes entre ses techniciens. Les finances du mois, avec leur export, pour les deux.

## Sans Mac
Chaque PR qui touche `apps/ios` lance deux contrôles en même temps : `ci-ios-logique` (Linux : style et tests, le premier à répondre) et `ci-ios` (macOS : compilation et parcours). Un commentaire de la PR montre les captures des écrans **nouveaux ou modifiés** par rapport à `dev` ; les journaux sont dans l'archive **captures-ios** de l'exécution.

## Avec un Mac
Ouvrir `Kitchn.xcodeproj` avec Xcode 26, choisir un iPhone simulé, lancer. L'application appelle `http://localhost:8080` ; pour une autre adresse, créer `Config/Local.xcconfig` :
```
KITCHN_API_URL = https:/$()/adresse-de-l-api
```

## Reste à fixer avant TestFlight
Identifiant de l'application (`dev.kitchn.app` est provisoire), icône, compte Apple Developer : voir F30.
