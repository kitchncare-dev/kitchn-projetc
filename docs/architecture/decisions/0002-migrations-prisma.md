# 0002 : Migrations de la base avec Prisma Migrate et un Cloud Run Job

- **Date** : 2026-12-01
- **Statut** : acceptée (remplace la version Alembic utilisée par l'API de test)

## Contexte
La base Cloud SQL n'est joignable que depuis le réseau privé du projet (`0005-reseau-prive-cloud-sql.md`) : un runner GitHub Actions ne peut pas s'y connecter.
Le schéma doit évoluer sans que personne ne se connecte à la base, avec le même mécanisme que le déploiement des services, et en restant relu par un humain.

## Décision
- Le schéma est décrit dans `apps/api/prisma/schema.prisma` ; chaque évolution produit une migration SQL versionnée dans `apps/api/prisma/migrations/<horodatage>_<nom>/migration.sql`, générée par `prisma migrate dev` **puis relue et complétée à la main**.
- Ce que Prisma ne sait pas décrire est écrit en SQL dans la même migration (`prisma migrate dev --create-only` puis édition) : extensions (`citext`, `postgis`), contraintes `CHECK`, index partiels, droits (`GRANT`), politiques RLS, fonctions. Voir `0006-acces-base-moindre-privilege.md`.
- Le **Cloud Run Job** `my-api-migrate` exécute `node scripts/migrate.mjs` avec la **même image que l'API** : `prisma migrate deploy` avec l'utilisateur **propriétaire du schéma** (`app`, mot de passe `DB_PASSWORD`, TLS sur l'IP privée `DB_HOST`), puis rattachement de l'utilisateur IAM de l'API au rôle `app_runtime` (`0006`).
- Les tables sont dans un schéma PostgreSQL dédié, **`app`**, créé et possédé par l'utilisateur `app` : pas de conflit avec ce qui reste dans `public`, et pas de problème de droits sur `public` (PostgreSQL 15+).
- `deploy.yml` enchaîne : image → mise à jour du Job → **exécution du Job (`--wait`)** → déploiement de l'API → vérification. Si la migration échoue, l'API n'est pas déployée.
- Une migration est **générée** par `npm --prefix apps/api run db:migration -- --name <nom>` (`prisma migrate dev --create-only`, sur une base de test), jamais écrite de zéro ; le SQL que Prisma ne sait pas produire est ajouté à la fin du fichier.
- Les tests e2e (CI et jobs des agents, PostgreSQL 16 jetable) appliquent toutes les migrations, puis vérifient que la base migrée correspond exactement à `schema.prisma` (`prisma migrate diff --from-config-datasource --to-schema … --exit-code`) : tout écart fait échouer les tests.
- Les agents écrivent les migrations ; un humain les relit toujours.

## Conséquences
- Prisma Migrate n'a pas de migration « descendante » : pas de retour arrière automatique du schéma. Chaque migration reste compatible avec la version précédente de l'API (on ajoute avant de supprimer).
- Aucune suppression ni aucun renommage sans validation humaine écrite dans l'issue.
- En production, sauvegarde Cloud SQL à la demande avant la migration.
- Ne jamais modifier une migration déjà appliquée : on en crée une nouvelle.

## Mise en service (une fois par environnement)
1. Rien à supprimer : `table_01` et `alembic_version` (API de test) sont dans le schéma `public`, que Prisma n'utilise pas. Leur suppression pourra se faire plus tard (validation humaine).
2. Appliquer Terraform à la main (`infra/envs/<env>`) pour la nouvelle commande du Job, **avant** de fusionner le `deploy.yml` qui l'utilise.
3. Fusionner : le déploiement exécute le Job avant l'API.

## Point de vigilance : extensions
Une extension (`citext`, `postgis`) se crée dans un schéma précis : la migration qui l'active indique `CREATE EXTENSION IF NOT EXISTS citext SCHEMA app;` pour que ses types soient visibles depuis le schéma `app`.
