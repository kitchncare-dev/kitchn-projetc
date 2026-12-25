# Mise en service du temps réel (SSE, ADR 0027)

Le code est livré **éteint**. Sans `REALTIME_ENABLED=true`, rien n'est publié et `GET /v1/me/events` répond 204 : le site garde ses relevés allégés. L'allumer demande du Terraform, réservé à un humain. Les extraits ci-dessous sont des propositions, **non testées** (`terraform plan` à relire).

## 1. D'abord : l'alerte de lenteur de l'API
L'alerte « Lenteur de l'API » (`infra/modules/observability/alerts.tf`) mesure la durée de toutes les requêtes de `my-api`. Un flux dure 4 minutes : il compterait comme une requête de 240 s, et l'alerte se déclencherait sans panne, en réveillant l'agent SRE. Cette métrique ne sait pas distinguer les routes : il faut une métrique tirée des journaux, sans le flux.

```hcl
resource "google_logging_metric" "api_latency" {
  project         = var.project_id
  name            = "api_request_latency"
  filter          = <<-EOT
    resource.type="cloud_run_revision"
    resource.labels.service_name="${var.api_service}"
    log_id("run.googleapis.com/requests")
    NOT httpRequest.requestUrl:"/v1/me/events"
  EOT
  value_extractor = "EXTRACT(httpRequest.latency)"
  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "DISTRIBUTION"
    unit        = "s"
  }
}
```

Dans la condition de l'alerte `api_latency` :
- filtre : `metric.type="logging.googleapis.com/user/${google_logging_metric.api_latency.name}" AND resource.type="cloud_run_revision"` ;
- seuil en **secondes** : `var.latency_p95_ms / 1000`.

La courbe de latence du tableau de bord (`dashboard.tf`) a le même défaut, sans conséquence sur les alertes.

## 2. Ensuite : allumer
Sur `my-api` (`main.tf`) **et** sur `my-api-worker` (`notifications.tf`), avec une variable `realtime_enabled` (à `true` en dev d'abord) :

```hcl
env {
  name  = "REALTIME_ENABLED"
  value = tostring(var.realtime_enabled)
}
```

Le worker en a besoin pour annoncer les vagues de recherche, les retards et les délais des devis.

## 3. Coût et capacité
- Une instance de `my-api` et une de `my-web-app` restent allumées tant qu'un onglet est **visible** (30 s de plus une fois caché). En dev aussi : fermer les onglets pour laisser les services redescendre à zéro.
- Chaque flux occupe une place de requête (80 par instance par défaut). La limite de 50 flux par instance en garde 30 pour le reste ; au-delà, les écrans restent aux relevés. Pour plus d'écrans : augmenter `max_instance_request_concurrency` des deux services et `REALTIME_MAX_STREAMS`, après un test de charge.

## 4. Vérifier
1. Ouvrir le suivi d'une demande (restaurateur) et la mission (technicien) sur deux navigateurs, envoyer un message : il s'affiche en une seconde environ.
2. Dans les outils du navigateur, `/bff/evenements` reste ouvert et reçoit `ready` puis `ping`. Un 204 : temps réel éteint, Redis absent ou instance pleine.
3. Journal de l'API : « Temps réel coupé, les écrans gardent leurs relevés » signale Redis injoignable. Rien n'est perdu, les écrans relisent.

## Revenir en arrière
`realtime_enabled = false`, puis appliquer : les écrans reprennent leurs relevés, sans déploiement.
