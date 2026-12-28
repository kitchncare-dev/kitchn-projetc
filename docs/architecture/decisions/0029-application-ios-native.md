# 0029 : Application iPhone native

- **Date** : 2026-12-26
- **Statut** : **proposée**. Décidé par le propriétaire : application native, faite de zéro avec Xcode, sur l'API existante, compilée et testée sur les machines macOS de GitHub, développée par un agent. Les autres choix ci-dessous sont à valider avec la PR.
- **Précise** : `0004-authentification-sessions.md` (section « Mobile »).

## Contexte
Le technicien travaille sur la route et le restaurateur en plein service : leur outil est le téléphone. Le site marche sur mobile, mais ne reçoit rien écran éteint. Le propriétaire écarte Expo et l'enveloppe web, et n'a pas de Mac dédié au projet.

## Décision
1. **Swift 6 et SwiftUI, sans dépendance externe.** Xcode 26, iOS 18 au minimum, iPhone en portrait.
2. **L'application appelle `/v1` directement**, sans passer par Next.js. Jeton de renouvellement dans le trousseau, jeton d'accès en mémoire (ADR 0004). Les règles métier restent dans l'API.
3. **La logique est dans un paquet Swift (`KitchnCore`)**, testé sans simulateur en quelques secondes ; les vues ne font qu'afficher.
4. **Outils d'Xcode uniquement** : Swift Testing (logique), XCUITest (peu de parcours), swift-format (style).
5. **Machines macOS de GitHub** (`macos-26`), gratuites tant que le dépôt est public. `ci-ios` tourne sur une PR si `apps/ios` change, en même temps qu'un contrôle rapide sous Linux (`ci-ios-logique`). Rien n'est rejoué à la fusion dans `dev` : rien n'est déployé. L'agent `agent-ios` (label `ai-ios`) développe sur la même sorte de machine et regarde ses captures d'écran. Un commentaire de la PR montre les captures nouvelles ou différentes de celles de `dev` ; les images sont dans le dépôt, hors des branches, sous `refs/captures/<numéro>` et `refs/captures/dev` (la référence, complétée à chaque fusion par les captures de la PR).
6. **Signature à part** : aucun certificat ni clé Apple dans la CI ni chez l'agent. TestFlight aura son propre workflow, approuvé à la main.

## Écarté
| Option | Raison |
|---|---|
| Expo, React Native, enveloppe web | Écartés par le propriétaire |
| Mac loué (Scaleway, AWS) | Payant et à entretenir ; utile seulement s'il faut manipuler Xcode à distance |
| Mac virtuel sur Google Cloud | Non proposé ; Apple n'autorise macOS que sur du matériel Apple |
| Xcode Cloud | Demande déjà le compte Apple ; ne fait pas tourner notre agent |

## Conséquences
- Une route modifiée peut casser une version installée que l'on ne peut pas rappeler : l'API **ajoute avant de supprimer**, comme pour les migrations.
- Machine lente (3 cœurs, 7 Go) : la logique se teste hors simulateur.
- Dépôt public : code, journaux et captures sont visibles. Données inventées seulement.
- Dépôt rendu privé : les minutes macOS deviennent payantes.
- **Notifications push** : l'API ne sait pas encore en envoyer (APNs). Le flux SSE (ADR 0027) s'arrête quand l'application passe en arrière-plan. Un ADR sera nécessaire.
