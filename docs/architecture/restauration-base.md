# Sauvegarde et restauration de la base (Cloud SQL)

Réglages dans `infra/modules/app/main.tf` (`backup_configuration`). La sauvegarde finale à la suppression de l'instance (`final_backup_config`) demande le fournisseur Terraform google 7.2 ou plus : elle sera ajoutée avec ce passage (le dépôt est en 6.x) ; d'ici là, `deletion_protection` empêche la suppression de la prod.

| | Dev | Prod |
|---|---|---|
| Sauvegarde automatique quotidienne | 7 gardées | 14 gardées |
| Restauration à la minute près (PITR) | non | 7 jours |
| Sauvegardes gardées après suppression de l'instance | non | 30 jours |
| Haute disponibilité (deux zones) | non | prévue au lancement public, avec une machine à cœur dédié |

## Restaurer (opérations humaines, console Google Cloud ou `gcloud`)

Jamais par un agent. On ne restaure jamais par-dessus l'instance de prod sans avoir d'abord cloné.

1. **Donnée effacée ou corrompue par erreur** : cloner l'instance à la minute qui précède l'erreur (Cloud SQL, instance, « Cloner », point dans le temps). Comparer, puis recopier les lignes utiles dans la prod. Supprimer le clone.
2. **Instance perdue ou inutilisable** : restaurer la dernière sauvegarde sur une nouvelle instance, puis faire pointer Terraform et l'API dessus.
3. **Après toute restauration** : vérifier `/dbup`, l'état des migrations (`my-api-migrate`) et les droits de `app_runtime`.

## Test régulier

Une fois par trimestre : cloner la prod à un instant donné, vérifier que l'API de dev peut lire le clone (ou compter quelques tables), noter la durée, supprimer le clone.
