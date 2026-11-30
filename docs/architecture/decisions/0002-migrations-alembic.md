# 0002 : Migrations de la base avec Alembic et un Cloud Run Job

- **Date** : 2026-11
- **Statut** : acceptée

## Contexte
La base Cloud SQL n'est joignable que par l'API (socket `/cloudsql`) : un runner GitHub Actions ne peut pas s'y connecter.
Le schéma doit évoluer sans que personne ne se connecte à la base, avec le même mécanisme que le déploiement des services, et en restant relu par un humain.

## Décision
- Le schéma est décrit par des **migrations Alembic** versionnées dans `apps/api/migrations/versions/` (une migration = un fichier, numérotée `0001`, `0002`…).
- Un **Cloud Run Job** `my-api-migrate`, défini dans Terraform, exécute `alembic upgrade head` avec la **même image que l'API**, le même compte `sa-app-runtime` et le même secret `db-password`.
- `deploy.yml` enchaîne : image → mise à jour du Job → **exécution du Job (`--wait`)** → déploiement de l'API → vérification. Si la migration échoue, l'API n'est pas déployée.
- Les agents écrivent les migrations ; un humain les relit toujours.

## Conséquences
- Pas de retour arrière automatique du schéma : le retour arrière de `deploy.yml` ne remet que l'ancienne version de l'API. Chaque migration doit donc rester compatible avec la version précédente (on ajoute avant de supprimer).
- Aucune suppression ni aucun renommage sans validation humaine écrite dans l'issue.
- Une seule migration « tête » à la fois : un test vérifie qu'il n'y a pas deux migrations en parallèle.
- En production, prévoir une sauvegarde Cloud SQL à la demande avant la migration (à ajouter à l'étape prod).

## Mise en service (une fois par environnement)
1. Appliquer Terraform à la main (`infra/envs/<env>`) : crée le Job `my-api-migrate`. **À faire avant de fusionner** le `deploy.yml` qui l'utilise.
2. Fusionner : le déploiement exécute le Job avant l'API. Dans les journaux du Job, la ligne `Running upgrade  -> 0001` confirme la première migration.

## Point de vigilance : droits sur le schéma `public`
Depuis PostgreSQL 15, seul le propriétaire du schéma `public` peut y créer des tables. L'utilisateur `app` (créé par Terraform) n'en est pas propriétaire : la première migration peut échouer avec `permission denied for schema public`.
Si cela arrive, correction **unique par base** (dev, puis prod), avec l'utilisateur `postgres` : `GRANT ALL ON SCHEMA public TO app;`. Si elle est nécessaire, la rendre automatique dans Terraform et consigner ici la solution retenue.
