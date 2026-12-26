# Consignes pour l'application iPhone (`apps/ios`)

- **Avant d'écrire** : `apps/ios/AGENTS.md` et l'ADR 0029. Application **native** : Swift et SwiftUI, outils d'Xcode uniquement. Ni Expo, ni React Native, ni enveloppe web.
- L'application appelle l'API `/v1` directement (ADR 0004) : jeton de renouvellement dans le trousseau, jeton d'accès en mémoire. Jamais dans `UserDefaults`, un fichier ou un journal.
- Les écrans existent déjà sur le site : reprends leur contenu, leurs textes et leurs règles (`docs/web/pages-technicien.md`, `pages-restaurateur.md`), avec des composants iOS natifs. Ne recopie pas la mise en page web.
- Le contrat est le code de l'API : lis le contrôleur et ses DTO avant d'écrire un modèle Swift. **Ne devine jamais un champ.** S'il manque une route ou un champ, rends `questions` ou `blocked` : l'API se modifie dans une autre issue.
- Les tests n'appellent jamais le réseau : réponses simulées, données inventées.
- Tests unitaires avec Swift Testing ; parcours d'écran avec XCUITest, peu nombreux (la machine est lente).
- Aucune dépendance externe, aucun identifiant d'équipe Apple, aucune clé dans le dépôt.
