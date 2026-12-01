# 0002 : Migrations de la base avec Prisma Migrate et un Cloud Run Job

- **Date** : 2026-12-01
- **Statut** : acceptée (remplace la version Alembic utilisée par l'API de test)

## Contexte
La base Cloud SQL n'est joignable que depuis le réseau privé du projet (`0005-reseau-prive-cloud-sql.md`) : un runner GitHub Actions ne peut pas s'y connecter.
Le schéma doit évoluer sans que personne ne se connecte à la base, avec le même mécanisme que le déploiement des services, et en restant relu par un humain.

## Décision
- Le schéma est décrit dans `apps/api/prisma/schema.prisma` ; chaque évolution produit une migration SQL versionnée dans `apps/api/prisma/migrations/<horodatage>_<nom>/migration.sql`, générée par `prisma migrate dev` **puis relue et complétée à la main**.
- Ce que Prisma ne sait pas décrire est écrit en SQL dans la même migration (`prisma migrate dev --create-only` puis édition) : extensions (`citext`, `postgis`), contraintes `CHECK`, index partiels, droits (`GRANT`), politiques RLS, fonctions. Voir `0006-acces-base-moindre-privilege.md`.
- Le **Cloud Run Job** `my-api-migrate` exécute `prisma migrate deploy` avec la **même image que l'API**, mais avec l'utilisateur **propriétaire du schéma** (`app`), distinct de l'utilisateur de l'API (`0006`).
- `deploy.yml` enchaîne : image → mise à jour du Job → **exécution du Job (`--wait`)** → déploiement de l'API → vérification. Si la migration échoue, l'API n'est pas déployée.
- La CI applique toutes les migrations sur un PostgreSQL 16 jetable, puis vérifie que `schema.prisma` et les migrations concordent (`prisma migrate diff --exit-code`).
- Les agents écrivent les migrations ; un humain les relit toujours.

## Conséquences
- Prisma Migrate n'a pas de migration « descendante » : pas de retour arrière automatique du schéma. Chaque migration reste compatible avec la version précédente de l'API (on ajoute avant de supprimer).
- Aucune suppression ni aucun renommage sans validation humaine écrite dans l'issue.
- En production, sauvegarde Cloud SQL à la demande avant la migration.
- Ne jamais modifier une migration déjà appliquée : on en crée une nouvelle.

## Mise en service (une fois par environnement)
1. **Dev uniquement** : la base contient encore `table_01` et `alembic_version` (API de test). `prisma migrate deploy` refuse une base non vide sans historique Prisma (erreur P3005). Avant le premier déploiement de F01, les supprimer à la main (`DROP TABLE table_01, alembic_version;` avec l'utilisateur `app`, base `app`, depuis Cloud SQL Studio une fois l'IP publique coupée) : ce sont des données de test.
2. Appliquer Terraform à la main (`infra/envs/<env>`) pour la nouvelle commande du Job, **avant** de fusionner le `deploy.yml` qui l'utilise.
3. Fusionner : le déploiement exécute le Job avant l'API.

## Point de vigilance : droits sur le schéma `public`
Depuis PostgreSQL 15, seul le propriétaire du schéma `public` (ou un rôle ayant `CREATE` dessus) peut y créer des tables. Sur Cloud SQL, l'utilisateur `app` créé par Terraform est membre de `cloudsqlsuperuser`, ce qui a suffi en dev. Si la première migration échoue avec `permission denied for schema public` : `GRANT ALL ON SCHEMA public TO app;` avec l'utilisateur `postgres`, une fois par base.
