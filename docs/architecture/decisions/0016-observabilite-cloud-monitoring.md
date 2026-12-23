# ADR 0016 : observabilité avec Google Cloud Monitoring

- **Statut** : **accepté par le propriétaire le 2026-12-16** (choix ci-dessous). Code Terraform écrit pour **dev** ; à appliquer par un humain (`terraform plan` puis `apply` dans `infra/envs/dev`), puis à étendre à la prod une fois les seuils réglés.
- **Adresse des alertes** : `contact.kitchncare@gmail.com` (compte Google Cloud du projet).
- **Portée** : `infra/` (Terraform), un script bash d'appoint, pont Telegram (`ops/telegram-bridge`) pour les notifications.

## Contexte
Aucune surveillance n'est configurée : une panne de `my-api`, de la base ou du worker n'est vue que par un utilisateur.
Le propriétaire veut une chaîne complète, en trois temps :
1. **collecte** des métriques de santé ;
2. **centralisation** dans un tableau de bord Google Cloud Monitoring ;
3. **règles** sur ces métriques qui déclenchent des **alertes** ;
puis, plus tard, une alerte qui lance un **agent administrateur** chargé de la résoudre.

Ce qui existe déjà et compte ici :
- services Cloud Run `my-api`, `my-web-app`, `my-api-worker` (1 instance), Job `my-api-migrate` ;
- Cloud SQL PostgreSQL 16 (`db-f1-micro`, réseau privé), Memorystore Redis, bucket de fichiers ;
- routes `GET /health` (API, sans base), `GET /dbup` (API, avec base), `GET /api/health` (front) ;
- le pont Telegram (dev) qui notifie déjà le propriétaire et peut **éteindre l'environnement dev** (`/shutdown`).

## Choix du propriétaire (2026-12-16)
- **Environnements** : un seul module pour dev et prod, appliqué **d'abord en dev** pour régler les seuils, puis en prod.
- **Notifications** : **Telegram** (pont existant, nouvelle route `/alert` protégée par un jeton) **et e-mail** en secours.
- **Dev éteint** (`/shutdown`) : **aucune précaution** ; les alertes partent aussi pendant l'arrêt (bruit accepté).
- **Collecte** : **métriques natives seulement** dans ce premier temps. Les **métriques métier** viendront ensuite (taille de la file des tâches, délais de traitement…), car un service « en vie » peut être en échec pour d'autres raisons ; elles feront l'objet d'un ADR séparé.

## Décision proposée

### Stack : tout dans Google Cloud, sans nouveau fournisseur
Cloud Monitoring + Cloud Logging, déjà inclus dans les projets `kitchn-dev-515310` et `kitchn-prod-515310`.
Pas de Prometheus, Grafana, Datadog ni OpenTelemetry pour ce premier temps : les métriques natives couvrent la santé des services sans toucher au code.

| Maillon | Outil | Ressource Terraform |
|---|---|---|
| Collecte, services | métriques natives Cloud Run, Cloud SQL, Memorystore (automatiques) | aucune |
| Collecte, disponibilité vue de l'extérieur | **uptime checks** sur `/health`, `/dbup`, `/api/health` | `google_monitoring_uptime_check_config` |
| Collecte, erreurs applicatives | **métrique basée sur les journaux** `app_error_logs` (lignes `ERROR` par service : API, front, worker) ; échecs du Job de migration par la métrique native du Job | `google_logging_metric` |
| Centralisation | un **tableau de bord** par environnement, décrit en JSON | `google_monitoring_dashboard` |
| Règles et alertes | **politiques d'alerte** | `google_monitoring_alert_policy` |
| Notification | e-mail + **webhook vers le pont Telegram** (nouvelle route `/alert`) | `google_monitoring_notification_channel` |
| Temps 3 (pas encore créé) | canal **Pub/Sub** `ops-alerts` | `google_pubsub_topic` + canal `pubsub` |

Organisation (réalisée le 2026-12-16) :
- module `infra/modules/observability/` : `main.tf` (API Monitoring, canaux e-mail et Telegram), `uptime.tf`, `log-metrics.tf`, `dashboard.tf` (requêtes PromQL), `alerts.tf`, `variables.tf` (seuils réglables par environnement) ;
- appelé par `infra/envs/dev` seulement pour l'instant ; la prod l'appellera avec `enable_telegram = false` (le pont n'existe qu'en dev) tant qu'un webhook prod n'est pas décidé ;
- pont Telegram : route `POST /alert` (authentification Basic, utilisateur `monitoring`) ; mot de passe généré par Terraform (`random_password`, module `telegram-bridge`), rangé dans le secret `monitoring-alert-webhook-password` et donné au canal. Il est donc dans l'état Terraform, comme les mots de passe déjà générés par le module `app` (état chiffré dans le bucket GCS) ;
- script `infra/scripts/observability.sh`, lancé par un humain après l'application : `test-telegram` (fausse alerte de bout en bout) et `status` (règles, tests, canaux).

### Tableau de bord (une page par environnement)
1. Disponibilité : état des uptime checks (API, base via `/dbup`, front).
2. API et front : requêtes par seconde, taux de 5xx, latence p50/p95/p99, instances actives, CPU et mémoire.
3. Worker : instance en vie, redémarrages, erreurs des tâches.
4. Base : CPU, mémoire, disque, connexions, état (`up`).
5. Redis : mémoire utilisée, clients connectés.
6. Journaux : erreurs par service, échecs du Job de migration.

### Règles d'alerte proposées (seuils de départ, à ajuster après une ou deux semaines)
| Alerte | Condition | Gravité |
|---|---|---|
| API injoignable | uptime `/health` en échec dans 2 régions, 2 min | critique |
| Base injoignable | uptime `/dbup` en échec, 3 min | critique |
| Front injoignable | uptime `/api/health` en échec, 2 min | critique |
| Erreurs serveur | taux de 5xx de `my-api` > 5 % sur 5 min (et au moins 20 requêtes) | haute |
| Lenteur | latence p95 de `my-api` > 2 s sur 10 min | moyenne |
| Worker arrêté | aucune instance de `my-api-worker` pendant 10 min | haute |
| Base saturée | CPU > 80 % ou mémoire > 90 % pendant 15 min ; disque > 80 % | haute |
| Redis saturé | mémoire > 80 % pendant 15 min | moyenne |
| Balayages arrêtés | aucun balayage d'une minute du worker (`quotes-sweep`, `dispatch-sweep`, `arrival-watch`) pendant 10 min (journal `sweep_completed`, ADR 0024) | critique |
| Migration échouée | une exécution en échec du Job `my-api-migrate` | haute |
| Pic d'erreurs | plus de 20 lignes `ERROR` en 5 min sur un service | moyenne |

Chaque alerte porte une **documentation** (texte Markdown dans la politique) : cause probable et premières vérifications. Ce texte servira de consigne à l'agent du temps 3.

### Environnement dev éteint
`/shutdown` arrête volontairement la base et le worker : les alertes « base injoignable », « worker arrêté », « balayages arrêtés » et les uptime checks partiront pendant l'arrêt. Choix du propriétaire : rien de spécial (une sourdine automatique par le pont reste possible plus tard, rôle `roles/monitoring.snoozeEditor`).

### Temps 3 : agent administrateur (orientation, pas décidé)
> **2026-12-19** : orientation remplacée par la proposition des ADR 0018 à 0022 (agent SRE dans un projet Google Cloud dédié, Pub/Sub, Cloud Workflows, Firestore, Claude via Vertex AI). Plan : `../aiops/README.md`. Le texte ci-dessous est gardé pour l'historique.

Alerte → canal Pub/Sub → abonnement push vers le pont → `repository_dispatch` GitHub → workflow `agent-admin` qui reçoit l'alerte et sa documentation.
Points à trancher par le propriétaire avant ce temps, car ils touchent aux règles de `CLAUDE.md` :
- un agent n'a aujourd'hui **aucun** droit sur Google Cloud (pas de `gcloud`) : il faudrait une identité dédiée en **lecture** (journaux, métriques), et une liste fermée d'actions de réparation (redémarrer une révision, relancer le worker, rallumer la base) ;
- toute action qui modifie la production reste soumise à une **confirmation humaine** (bouton Telegram) ;
- le workflow vit dans `.github/`, réservé à l'humain : autorisation explicite nécessaire.

## Conséquences
- Aucune modification du code applicatif au premier temps ; aucune nouvelle dépendance npm.
- Coût : métriques natives gratuites ; uptime checks, métriques de journaux et conditions d'alerte dans les quotas gratuits ou pour quelques euros par mois à ce volume (à vérifier sur la page de tarification de Cloud Monitoring avant application).
- Limite connue : l'API écrit des journaux texte (logger NestJS par défaut), la gravité devait être déduite du flux (`stderr` = erreur). **Corrigé le 2026-12-23** : d'après la documentation de Google, un texte simple n'a pas de gravité ; la métrique `app_error_logs` (`severity>=ERROR`) ne compterait donc pas les erreurs de l'API et du worker (à confirmer dans Logs Explorer, puis à corriger dans Terraform par un humain). Des journaux JSON structurés (gravité, identifiant de requête) amélioreraient les alertes : chantier séparé.
- Deuxième temps prévu : **métriques métier** (taille et âge de la file BullMQ, délais de traitement des tâches, délais de diffusion, devis expirés) en métriques personnalisées (OpenTelemetry ou Managed Service for Prometheus), dans un nouvel ADR.

## Mise à jour du 2026-12-17 : fréquence des tests et production

- Les tests de disponibilité sont de vraies requêtes : en dev, ils empêchaient Cloud Run de redescendre à 0 instance. Fréquence, régions et tests retenus sont désormais des variables du module (`uptime_period`, `uptime_regions`, `uptime_checks`).
- Dev : `/dbup` et `/api/health` seulement, depuis 3 régions, toutes les 5 minutes (environ 1 700 requêtes par jour au lieu de 26 000). Une panne est vue en 5 à 10 minutes.
- Prod : module branché dans `infra/envs/prod/main.tf`. Tant qu'elle sert seulement à éprouver les mesures et les scénarios, réglage au plus économique : `/dbup` et `/api/health`, 3 régions, toutes les 15 minutes. Alertes par e-mail. Telegram attend une décision sur le pont (le pont actuel vit dans le projet dev).
