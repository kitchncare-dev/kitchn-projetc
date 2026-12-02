# 0006 : Accès de l'API à la base : moindre privilège plutôt que « tout en procédures stockées »

- **Date** : 2026-12-01
- **Statut** : acceptée (validée par le propriétaire le 2026-12-01)

## Contexte
Objectif : qu'une faille de l'API (injection, bug, vol de ses identifiants) ait le moins d'effet possible sur les données.
Option envisagée : l'API n'a aucun droit sur les tables et n'exécute que des procédures stockées.

## Analyse de l'option « tout en procédures stockées »

| Point | Effet |
|---|---|
| Injection SQL | Aucun gain réel : Prisma envoie déjà des requêtes **paramétrées**. Le risque d'injection n'existe qu'avec `$queryRawUnsafe` / `$executeRawUnsafe`, qu'on interdit. |
| API compromise | Gain faible : un attaquant qui a les identifiants de l'API appelle les mêmes procédures que l'API. Les procédures limitent **la forme** des écritures, pas **lesquelles** il fait. |
| Règles métier | Coupées en deux : une partie en PL/pgSQL, une partie en NestJS. La spécification demande l'inverse (règles dans NestJS). |
| Prisma | Perd l'essentiel de son intérêt : plus de requêtes typées, seulement des appels `$queryRaw` dont il faut typer le résultat à la main. |
| Tests et agents | PL/pgSQL plus difficile à tester (base réelle obligatoire), à relire et à faire écrire correctement par les agents. |
| Déploiement | Chaque changement de signature de procédure doit rester compatible avec l'ancienne version de l'API pendant le déploiement (double version des procédures). |

Conclusion : beaucoup de coût, peu de sécurité en plus pour ce projet.

## Décision : défense en profondeur, en quatre couches

### 1. Deux utilisateurs de base séparés
| Utilisateur | Utilisé par | Droits |
|---|---|---|
| `app` (mot de passe dans Secret Manager) | Job `my-api-migrate` **uniquement** | Propriétaire du schéma : crée et modifie les tables |
| `sa-app-runtime@<projet>.iam` (**IAM, sans mot de passe**) | API NestJS | Membre du rôle `app_runtime`, rien d'autre |

Le rôle `app_runtime` (`NOLOGIN`) est créé et doté de ses droits **par les migrations** :
- `SELECT, INSERT, UPDATE` sur les tables métier ; **pas de `DELETE`** (suppression logique par `archived_at`), sauf tables techniques listées (jetons expirés) ;
- `audit_logs`, `payment_events`, versions de devis acceptées : `INSERT, SELECT` seulement (le passé ne se réécrit pas) ;
- aucun `TRUNCATE`, `CREATE`, `ALTER`, `DROP`, `REFERENCES`, ni accès à `_prisma_migrations` ;
- `EXECUTE` sur les seules fonctions qui lui sont destinées.

Chaque nouvelle table reçoit ses droits explicitement dans sa migration (`GRANT … TO app_runtime`) : pas de droits par défaut implicites. Le Job de migration rattache ensuite l'utilisateur IAM au rôle (`GRANT app_runtime TO "<utilisateur IAM>"`, idempotent), car son nom dépend du projet.

Connexion de l'API : `pg` + `@prisma/adapter-pg`, en TCP + TLS vers l'IP privée de la base ; l'utilisateur est le compte de service (`sa-app-runtime@<projet>.iam`) et le mot de passe est un jeton OAuth renouvelé par `google-auth-library` (authentification IAM de Cloud SQL). Aucun mot de passe de base dans l'API.

### 2. Requêtes paramétrées uniquement
- Accès par le client Prisma. SQL brut seulement par `$queryRaw` en gabarit (paramétré), pour PostGIS ou des requêtes complexes, dans le `service` du module.
- `$queryRawUnsafe` et `$executeRawUnsafe` interdits (règle ESLint, bloquant en relecture).

### 3. Intégrité garantie par la base, pas seulement par le code
Contraintes `NOT NULL`, `CHECK` (statuts, montants positifs), clés étrangères, **index uniques partiels** (une seule affectation active par demande), déclencheurs pour `updated_at` et pour interdire la modification d'un devis accepté. Même un bug de l'API ne peut pas produire ces incohérences.

### 4. Isolation des organisations par Row-Level Security (en place depuis F04 : mécanisme détaillé dans `0007-row-level-security.md`)
- Les tables portant `organization_id` ont une politique RLS : une ligne n'est visible et modifiable que si son organisation fait partie du périmètre de la requête.
- L'API fixe ce périmètre au début de chaque transaction (`set_config('app.organization_ids', …, true)`) via une extension du client Prisma. Le propriétaire `app` n'est pas soumis à RLS ; `app_runtime` l'est.
- Effet : un filtre `organization_id` oublié dans le code ne provoque **pas** de fuite entre clients. Les tests de fuite de `../securite.md` restent obligatoires.

### Où les fonctions SQL restent utiles
Une fonction PL/pgSQL (`SECURITY INVOKER` par défaut) est acceptée quand une opération doit être **atomique et protégée de la concurrence** et qu'une contrainte ne suffit pas, par exemple `assign_technician(request_id, offer_id)`. Chaque fonction est justifiée dans la fiche de sa fonctionnalité. C'est l'exception, pas la règle.

## Conséquences
- Dès F01 : connexion IAM, rôle `app_runtime`, script de rattachement dans le Job de migration, règle ESLint.
- F04 introduit RLS ; chaque module suivant ajoute ses politiques dans ses migrations.
- Terraform : utilisateur IAM et droit `roles/cloudsql.instanceUser` (proposition de `0005`).
