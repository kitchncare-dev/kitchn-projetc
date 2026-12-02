# 0007 : Row-Level Security des données d'organisation

- **Date** : 2026-12-02
- **Statut** : acceptée
- **Complète** : `0006-acces-base-moindre-privilege.md` (couche 4)

## Contexte
L'isolation entre organisations est d'abord faite par l'API (`OrganizationAccessGuard`, filtres des services, tests de fuite). Une seconde barrière en base doit empêcher qu'un filtre oublié dans un service ne renvoie les données d'une autre organisation.
Contraintes : Prisma (adaptateur `pg`) réserve une connexion par requête SQL ou par transaction, depuis un pool partagé entre les requêtes HTTP ; l'API se connecte avec un utilisateur IAM membre de `app_runtime`, les migrations avec le propriétaire `app`.

## Décision

### Transmettre l'utilisateur à PostgreSQL
- Un middleware ouvre un **contexte de requête** (`AsyncLocalStorage`, `src/core/database/request-context.ts`) avant les gardes ; la garde d'authentification y inscrit l'utilisateur.
- Le pool `pg` de Prisma est un **`RlsPool`** (`src/core/database/rls-pool.ts`) : à **chaque réservation** de connexion (requête simple ou transaction), il pose le paramètre de session `app.user_id` avec l'utilisateur de la requête en cours (chaîne vide sinon). Le paramètre n'est réécrit que s'il change.
- Une connexion réutilisée ne garde donc jamais l'utilisateur d'une requête précédente (test e2e avec un pool d'une connexion).
- Écarté : envelopper chaque requête Prisma dans une transaction `set_config` + requête (extension Prisma) : incompatible avec les transactions interactives, et un aller-retour de plus à chaque requête.

### Politiques en base
- Fonctions `SECURITY DEFINER` dans le schéma `app` (propriétaire `app`, `search_path` fixé) : `current_user_id()`, `current_user_email()`, `user_organization_ids()` (appartenances actives), `user_invited_organization_ids()` (invitations en attente), `user_establishment_ids()`, `can_join_organization(org)`. Elles lisent les appartenances avec les droits du propriétaire, ce qui évite la récursion des politiques. `EXECUTE` réservé à `app_runtime`.
- Sans utilisateur (`app.user_id` vide) : **aucune ligne** des tables protégées.
- Tables protégées (migration `f04_row_level_security`) :

| Table | Lecture | Écriture |
|---|---|---|
| `organizations` | membre ; invité (en attente) ; créateur | création : `created_by` = utilisateur ; modification : membre |
| `organization_memberships` | membres de l'organisation ; sa propre appartenance | membre de l'organisation, ou l'utilisateur lui-même s'il peut entrer (créateur, invitation en attente) |
| `organization_invitations` | membres ; personne invitée | création : membre ; réponse : membre ou personne invitée |
| `establishments` | membres de l'organisation | membres de l'organisation |
| `establishment_memberships` | établissements des organisations de l'utilisateur | idem |

- Les permissions fines (rôle, établissements attribués) restent contrôlées par l'API : la RLS garantit le **périmètre d'organisation**, pas le détail des droits.
- Le propriétaire `app` (migrations, `scripts/grant-role.mjs`) n'est pas soumis à la RLS (pas de `FORCE ROW LEVEL SECURITY`).

### Tests
- L'API de test se connecte avec le rôle `e2e_runtime`, membre de `app_runtime` (créé par `test/global-setup.ts`) : la RLS s'applique pendant les tests comme en production. Les migrations et les tests qui inspectent la base utilisent l'adresse du propriétaire (`E2E_OWNER_DATABASE_URL`).
- `test/rls.e2e-spec.ts` vérifie directement en base, avec le rôle de l'API, qu'un non-membre ne lit, ne modifie ni ne rejoint une organisation, et qu'aucune ligne n'est visible sans utilisateur.

## Conséquences
- **Toute nouvelle table qui porte `organization_id`** (ou se rattache à une organisation) active la RLS et ses politiques **dans sa migration**, sur le modèle ci-dessus ; son test e2e de fuite passe par l'API, qui se connecte avec `e2e_runtime`.
- Une requête faite hors d'une requête HTTP authentifiée (tâche interne, webhook) ne voit aucune donnée protégée : ces traitements devront poser explicitement leur contexte (ADR à écrire avec F12 / F14).
- Le back-office (F06) aura besoin d'un accès transversal : il se fera par une politique dédiée (par exemple `app.is_platform_admin()`), pas en désactivant la RLS.
- Limite connue : le créateur d'une organisation peut toujours en lire la ligne `organizations` (nécessaire au `RETURNING` de la création), même s'il en est retiré plus tard ; il n'en voit plus ni les membres, ni les établissements, et l'API lui répond 404.
- Coût : au plus une requête `set_config` par réservation de connexion, et seulement quand l'utilisateur change.
