# Alléger les requêtes

Objectif : ne lire et n'envoyer que ce que la personne regarde. À l'échelle de milliers d'utilisateurs, une page qui charge
« tout au cas où » (toutes les opérations d'un mois, tout l'historique) coûte en base, en réseau, en mémoire du téléphone et
en batterie, pour des données que la plupart ne consultent jamais.

Ces règles s'appliquent à toute nouvelle page. Exemple de référence : les finances (R40 et T20), refaites le 2026-12-18.

## Règles

1. **Résumé en agrégats, pas en lignes.** La première vue d'une page porte des totaux calculés par l'API (sommes, nombres,
   répartitions), jamais la liste brute qui a servi à les calculer. Finances : le résumé porte `operations_count`, pas
   `operations`.
2. **Les N premiers et « Autres ».** Un classement (par établissement, par équipement…) renvoie les 5 premiers et un
   résumé du reste (`others: {count, total_cents}`), pas tous les groupes.
3. **Chargement à la demande.** Un onglet, un panneau repliable ou une section sous la ligne de flottaison ne lit ses
   données qu'à son ouverture (requête `enabled` ou composant monté seulement quand l'onglet est actif). Finances : les
   onglets « Opérations » et « Historique » ne font aucune requête tant qu'on ne les ouvre pas.
4. **Pagination côté serveur.** Toute liste qui peut grandir est paginée par l'API (`limit` / `offset` et `total`,
   ou curseur comme `next_before`), 20 par défaut, 100 au plus (convention de `api.md`). Le navigateur ne reçoit jamais une
   liste entière pour en afficher un morceau. « Afficher plus » lit la page suivante (`useInfiniteQuery`).
5. **Export produit à la demande.** Un fichier (CSV…) est généré par l'API au clic et relayé tel quel par le BFF, sans
   passer par la mémoire de la page. La page n'a donc pas besoin de garder toutes les lignes pour pouvoir exporter.
6. **Cache client réglé sur la durée de vie des données.** `staleTime` adapté : une période terminée (mois passé) ne change
   plus, relue au plus toutes les heures ; la période en cours toutes les minutes ; un historique de totaux toutes les
   5 minutes. Le cache est persisté sur l'appareil (ADR 0013) : revenir sur un onglet ou une page déjà vue ne refait pas de
   requête tant que la donnée est fraîche.
7. **Première vue rendue par le serveur.** La donnée du premier écran est lue par le serveur Next.js et injectée dans le
   cache (`initialData`) : pas de second aller-retour du navigateur au chargement.
8. **Changer la forme d'une donnée mise en cache change sa clé** (ex. `["finances", "v2", …]`), pour qu'une ancienne copie
   gardée sur l'appareil ne soit jamais relue avec la nouvelle forme.

## Effet mesuré sur les finances (maquette, mois de 45 opérations)

- Ouverture de la page : une seule lecture côté serveur (le résumé), aucune requête du navigateur.
- Onglet « Opérations » : 20 lignes (environ 8 ko), puis 20 par « Afficher plus » ; rien si l'onglet n'est pas ouvert.
- Avant : toutes les opérations du mois étaient envoyées à chaque ouverture, qu'on les regarde ou non ; un mois de
  30 000 opérations aurait pesé plusieurs mégaoctets à chaque visite.

## Pistes non encore appliquées

- Relevés périodiques du front (empreinte, messagerie, pastilles) : proposition chiffrée dans `allegement-releves-proposition.md`, à choisir avec l'ADR 0027 (temps réel).

- Index en base adaptés aux lectures paginées par mois (à mesurer avant d'ajouter).
- Pagination par curseur (`after_id`) plutôt que par `offset` pour les très longues listes.
- Compression HTTP et en-têtes `ETag` sur les lectures, si Cloud Run ou le BFF ne les ajoutent pas déjà.
