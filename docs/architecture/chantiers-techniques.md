# Chantiers techniques à venir

Évolutions de l'infrastructure ou du socle qui ne sont pas des fonctionnalités de la carte (`../fonctionnalites/carte.md`).
Un chantier qui touche `infra/`, `ops/` ou `.github/` est fait par un humain (ces dossiers sont interdits aux agents) ; un choix de service ou de fournisseur passe par un ADR validé.

| # | Chantier | Priorité | Statut | Demandé le |
|---|---|---|---|---|
| T01 | Base PostgreSQL plus robuste : haute disponibilité et répliques en lecture | à fixer | prévu | 2026-12-04 |
| T02 | Interrupteur Telegram : droits manquants (`/start_all` refusé en 403) et nombre d'instances dans `/etat` | haute | en cours : droits ajoutés dans `infra/` (à appliquer), code du bot à faire | 2026-12-04 |
| T03 | Agent SRE (AIOps) : diagnostic et remédiation des incidents, sur Google Cloud | à fixer | prévu : documentation et ADR 0018 à 0022 proposés, rien n'est mis en place | 2026-12-19 |

## T01 : base PostgreSQL plus robuste

**Besoin** (propriétaire, 2026-12-04) : une base primaire et des copies (« maître / esclave ») pour que la donnée soit répliquée et pour supporter plus de lectures.

**Situation actuelle** (`infra/modules/app/main.tf`) : une seule instance Cloud SQL PostgreSQL 16 (édition Enterprise, une zone), sauvegardes quotidiennes activées, sans restauration à un instant donné ni réplique. Une panne de zone ou de l'instance arrête l'application.

**Pistes à trancher dans un ADR** (aucune n'est choisie) :
1. **Haute disponibilité** (`availability_type = "REGIONAL"`) : une instance de secours dans une autre zone, réplication **synchrone**, bascule automatique (une à deux minutes de coupure). Protège contre la panne, n'ajoute aucune capacité de lecture. Coût : environ le double de l'instance.
2. **Répliques en lecture** : copies **asynchrones** (léger retard) qui acceptent seulement les lectures, dans la même région ou une autre (reprise après sinistre). Coût : une instance complète par réplique.
3. **Restauration à un instant donné** (`point_in_time_recovery_enabled`) : rejoue les journaux jusqu'à la minute voulue après une erreur de données. Peu coûteux, indépendant des deux autres.

Ce que l'application devra changer pour lire sur les répliques :
- deux connexions Prisma, primaire et réplique (par exemple l'extension officielle `@prisma/extension-read-replicas`, dépendance à justifier) ; écritures, verrous (`SELECT … FOR UPDATE`) et lectures qui suivent une écriture **toujours sur la primaire** (délai de réplication) ; seules les listes et consultations sans enjeu vont sur la réplique ;
- la RLS et le contexte (`app.user_id`, `app.system`) fonctionnent aussi sur une réplique : `RlsPool` doit être utilisé pour les deux connexions ;
- l'utilisateur IAM de l'API et le rôle `app_runtime` existent sur la réplique (ils sont répliqués) ; le compte de service doit pouvoir s'y connecter (`roles/cloudsql.client` sur le projet, déjà le cas) ;
- les migrations ne s'appliquent qu'à la primaire (le Job `my-api-migrate`).

À prévoir aussi :
- **Connexions** : avec la montée en charge, chaque instance de l'API (et du worker) ouvre son propre pool ; le total doit rester sous `max_connections` de l'instance (dépend de `db_tier`). Fixer la taille du pool par instance, ou ajouter un pooler (Managed Connection Pooling de Cloud SQL Enterprise Plus, ou PgBouncer) dans le même ADR.
- **Interrupteur Telegram** : `/shutdown` et `/start_all` devront aussi arrêter et démarrer les répliques (et `/etat` les décrire).
- **Environnements** : en dev, une base simple suffit probablement ; la haute disponibilité et les répliques visent la prod.
- Documenter le choix dans un ADR (`decisions/`), puis dans `vue-ensemble.md` et `modele-donnees.md`.

## T02 : interrupteur Telegram

Constat du 2026-12-04 : `/start_all` démarre la base mais la modification des 3 services Cloud Run est refusée (HTTP 403). La lecture de ces services fonctionne, la modification non.

Cause certaine pour `my-api` et `my-api-worker` : ces services sont reliés au VPC (Direct VPC egress). Les modifier exige de pouvoir lire le réseau, droit donné au compte de déploiement (`roles/compute.networkViewer`, `infra/modules/github-deploy/main.tf`) mais **pas** au compte du bridge. Pour `my-web-app` (sans VPC), la cause n'est pas établie : le bridge n'affiche que le code HTTP, pas la raison donnée par Google.

À faire (humain, `infra/modules/telegram-bridge/main.tf` puis `terraform apply` ; `ops/telegram-bridge` puis workflow `deploy-bridge`) :
1. **Fait dans le code, à appliquer** (`terraform apply`) : `roles/compute.networkViewer` pour le compte `sa-telegram-bridge` (comme `deploy_network_viewer`), et rôle personnalisé `telegramBridgeStatusReader` (`monitoring.timeSeries.list`) pour l'étape 3.
2. Afficher dans Telegram et dans les journaux le message d'erreur de Google (`error.message` de la réponse) à côté du code HTTP : il nomme la permission manquante, ce qui réglera le cas de `my-web-app`.
3. `/etat` : nombre d'instances en marche par service (actives et en attente), avec le minimum et le maximum de la révision et une alerte « montée en charge » quand il y en a plus que le minimum. Source : métrique Cloud Monitoring `run.googleapis.com/container/instance_count` (regroupée par `service_name` et `state`, 1 à 3 minutes de retard). Droit nécessaire : `monitoring.timeSeries.list` (rôle personnalisé de l'étape 1).
4. Noter que le worker est limité à **une instance** (`max_instance_count = 1`, `infra/modules/app/notifications.tf`) : il ne peut pas se multiplier tant que ce maximum n'est pas relevé. L'API et le front montent de 0 à 3 instances en dev (`min_instances`, `max_instances`).

## T03 : agent SRE (AIOps)

**Besoin** (propriétaire, 2026-12-19) : un agent hébergé dans Google Cloud qui reçoit les alertes, diagnostique avec Claude (Vertex AI), choisit une remédiation dans un catalogue fermé, la fait exécuter sous garde-fous et vérifie le rétablissement.

**État** : documentation seulement. Plan de travail, phases, MVP et suivi : `aiops/README.md`. Décisions proposées, à valider : ADR 0018 (architecture), 0019 (modèle), 0020 (identités et garde-fous), 0021 (moteur de règles et runbooks), 0022 (autonomie progressive). Les questions à trancher avant le premier lot sont dans la section 3 du plan.
