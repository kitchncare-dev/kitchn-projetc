# Tests de charge (k6, dev)

Scripts : `apps/api/load/` (mode d'emploi : `apps/api/load/README.md`). Décision du propriétaire : k6, en **dev**, lancé **à la main**. Ni la CI ni un agent ne lancent ces tests ; la prod n'est jamais visée (liste de cibles fermée dans les scripts).

## Ce qu'on cherche à savoir
1. Combien d'écrans ouverts dev supporte avec le relevé périodique actuel du front (polling) avant que la latence p95 dépasse 800 ms, et quel maillon cède le premier : instances de l'API (3 au plus en dev), connexions à la base (5 par instance, `db-f1-micro`), processeur de la base.
2. Le gain réel d'un allègement des requêtes ou du temps réel (ADR 0027, proposée) : même test avant et après.
3. Vidéos : temps d'attente dans la file de conversion quand plus de 3 vidéos arrivent ensemble (ADR 0026), durée réelle d'une conversion.

## Avant le test
- **Fenêtre** : en dehors des essais manuels en cours sur dev, 30 min au plus. Prévenir les autres utilisateurs de dev.
- **Agent SRE** : un test qui pousse dev au-delà de ses seuils déclenche les alertes « Lenteur de l'API » (p95 > 2 s pendant 10 min) ou « Erreurs serveur » (> 5 % de 5xx sur 5 min). L'agent les reçoit, les diagnostique (appels au modèle, dans le plafond quotidien) et peut proposer une action.
  - Envoyer `/sre_off` sur Telegram avant le test : interrupteur activé, aucune action ni bouton d'approbation ; les diagnostics continuent (c'est aussi un bon essai de bout en bout de l'agent).
  - Ne pas utiliser `/shutdown` pour couper les diagnostics : il éteint les services.
  - Après le test et le retour au calme : `/sre_on` si l'agent était actif avant.
- **Comptes de test** : un restaurateur avec une demande en cours (idéalement avec un technicien affecté, pour la messagerie), un technicien, un équipement sans demande en cours pour les écritures. Jamais un compte réel.
- **Données** : le test d'écriture modifie un brouillon puis le supprime ; le test vidéo crée des brouillons, envoie des vidéos (stockage, minutes de job de conversion) puis supprime les brouillons. Les vidéos sont effacées par la rétention (ADR 0025).
- **Point de départ** : noter l'état de dev (révisions en service, nombre d'instances, `/etat` sur Telegram).

## Paliers conseillés (`polling.js`)
| Essai | `K6_USERS` | `K6_TECHS` | Requêtes par seconde, environ | But |
|---|---|---|---|---|
| 1 | 10 | 5 | 6,5 | Fumée : tout répond en 2xx |
| 2 | 30 | 10 | 19 | Usage d'un lancement régional |
| 3 | 60 | 20 | 39 | Limite attendue de dev (3 instances, 15 connexions) |
| 4 | 100 | 30 | 64 | Point de rupture, seulement si l'essai 3 est sain |

Entre deux essais : 5 min de pause (les instances redescendent, les alertes se referment). Un restaurateur sur le suivi d'une demande avec la messagerie ouverte émet environ 0,6 requête par seconde ; un technicien sur l'accueil, environ 0,05.

## Pendant le test
Console Google Cloud, projet dev :
- Cloud Run `my-api` : instances, latence, requêtes par code, utilisation processeur et mémoire.
- Cloud SQL : connexions actives, processeur, attente des verrous.
- Journaux de `my-api` : erreurs `P1001`, `P2024` (attente d'une connexion du pool), délais dépassés.
Arrêter le test (Ctrl+C) si le taux d'erreur dépasse 10 % ou si les essais manuels sur dev sont gênés.

## Après le test
- Noter dans le compte rendu (issue du test) : version (révision `my-api`), palier, p95 par scénario, taux d'erreur, nombre maximal d'instances, connexions maximales à la base, premier maillon saturé.
- Remettre l'agent comme avant (`/sre_on`), vérifier qu'aucun brouillon de test ne reste (le script le signale s'il n'a pas pu le supprimer).
- Comparer avec le test précédent avant toute décision (taille de la base, instances, pooler : `chantiers-techniques.md`).

## Environnement de préproduction (ADR 0023)
Dev suffit pour ces tests : ils mesurent nos propres limites, pas celles de la prod. Un essai à la taille de la prod (instances minimales à 1, base plus grande) demanderait le staging temporaire de l'ADR 0023, dont la mise en œuvre reste **proposée** (projet, adaptation du module `app` et workflow GitHub : travail humain). Les scripts acceptent une autre cible seulement si elle est ajoutée à leur liste fermée, par une PR relue.

## Fiches d'incident liées
`procedures-incident.md` : latence élevée, erreurs 5xx, connexions de la base saturées, limitation des connexions (429), file de conversion vidéo en retard.
