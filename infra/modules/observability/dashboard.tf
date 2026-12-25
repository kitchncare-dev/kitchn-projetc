# ---------------------------------------------------------------------------
# Tableau de bord de l'environnement (Cloud Monitoring > Tableaux de bord), une page en 2 colonnes :
# disponibilité, API et front, worker, base, Redis, journaux. Requêtes en PromQL sur les métriques natives.
# ---------------------------------------------------------------------------

locals {
  run_sel   = "monitored_resource=\"cloud_run_revision\""
  app_svcs  = "service_name=~\"${var.api_service}|${var.web_service}|${var.worker_service}\""
  web_svcs  = "service_name=~\"${var.api_service}|${var.web_service}\""
  db_sel    = "monitored_resource=\"cloudsql_database\",database_id=\"${local.db_id}\""
  redis_sel = "monitored_resource=\"redis_instance\",instance_id=~\".*/${local.redis_id}\""

  # Un graphique = un titre, une ou plusieurs requêtes PromQL, une unité d'axe
  charts = [
    { section = "Disponibilité" },
    {
      title = "Tests de disponibilité réussis (1 = toutes les régions OK)"
      queries = ["avg by (check_id) (avg_over_time(monitoring_googleapis_com:uptime_check_check_passed{monitored_resource=\"uptime_url\"}[15m]))"]
      unit  = "ratio"
    },
    {
      title = "Temps de réponse des tests de disponibilité (ms)"
      queries = ["avg by (check_id) (monitoring_googleapis_com:uptime_check_request_latency{monitored_resource=\"uptime_url\"})"]
      unit  = "ms"
    },

    { section = "API et front" },
    {
      title = "Requêtes par seconde"
      queries = ["sum by (service_name) (rate(run_googleapis_com:request_count{${local.run_sel},${local.web_svcs}}[5m]))"]
      unit  = "req/s"
    },
    {
      title = "Part de réponses 5xx"
      queries = ["sum by (service_name) (rate(run_googleapis_com:request_count{${local.run_sel},${local.web_svcs},response_code_class=\"5xx\"}[5m])) / sum by (service_name) (rate(run_googleapis_com:request_count{${local.run_sel},${local.web_svcs}}[5m]))"]
      unit  = "ratio"
    },
    {
      title = "Latence de l'API hors temps réel : p50, p95, p99 (ms)"
      queries = [
        for q in ["0.5", "0.95", "0.99"] :
        "1000 * histogram_quantile(${q}, sum by (le) (rate(logging_googleapis_com:user_${google_logging_metric.api_latency.name}_bucket{${local.run_sel}}[5m])))"
      ]
      unit = "ms"
    },
    {
      title = "Instances actives"
      queries = ["sum by (service_name) (run_googleapis_com:container_instance_count{${local.run_sel},${local.app_svcs}})"]
      unit  = "instances"
    },
    {
      title = "CPU des conteneurs (p95)"
      queries = ["histogram_quantile(0.95, sum by (service_name, le) (rate(run_googleapis_com:container_cpu_utilizations_bucket{${local.run_sel},${local.app_svcs}}[5m])))"]
      unit  = "ratio"
    },
    {
      title = "Mémoire des conteneurs (p95)"
      queries = ["histogram_quantile(0.95, sum by (service_name, le) (rate(run_googleapis_com:container_memory_utilizations_bucket{${local.run_sel},${local.app_svcs}}[5m])))"]
      unit  = "ratio"
    },

    { section = "Worker et migrations" },
    {
      title = "Instances du worker (1 attendue)"
      queries = ["sum(run_googleapis_com:container_instance_count{${local.run_sel},service_name=\"${var.worker_service}\"}) or vector(0)"]
      unit  = "instances"
    },
    {
      title = "Exécutions du Job de migration"
      queries = ["sum by (result) (increase(run_googleapis_com:job_completed_execution_count{monitored_resource=\"cloud_run_job\",job_name=\"${var.migrate_job}\"}[1h]))"]
      unit  = "exécutions"
    },

    { section = "Base de données" },
    {
      title = "CPU, mémoire et disque de la base"
      queries = [
        "avg(cloudsql_googleapis_com:database_cpu_utilization{${local.db_sel}})",
        "avg(cloudsql_googleapis_com:database_memory_utilization{${local.db_sel}})",
        "avg(cloudsql_googleapis_com:database_disk_utilization{${local.db_sel}})",
      ]
      unit = "ratio"
    },
    {
      title = "Connexions PostgreSQL"
      queries = ["sum(cloudsql_googleapis_com:database_postgresql_num_backends{${local.db_sel}})"]
      unit  = "connexions"
    },

    { section = "Redis et journaux" },
    {
      title = "Mémoire utilisée par Redis"
      queries = ["avg(redis_googleapis_com:stats_memory_usage_ratio{${local.redis_sel}})"]
      unit  = "ratio"
    },
    {
      title = "Lignes ERROR dans les journaux (par 5 min)"
      queries = ["sum by (service_name) (increase(logging_googleapis_com:user_${google_logging_metric.error_logs.name}{monitored_resource=\"cloud_run_revision\"}[5m]))"]
      unit  = "lignes"
    },
  ]

  # Chaque tuile est encodée à part : les titres de section et les graphiques n'ont pas la même forme
  widgets = [
    for chart in local.charts : lookup(chart, "section", "") != "" ? jsonencode({
      title = lookup(chart, "section", "")
      text  = { content = "", format = "MARKDOWN" }
      }) : jsonencode({
      title = lookup(chart, "title", "")
      xyChart = {
        dataSets = [for q in lookup(chart, "queries", []) : {
          plotType        = "LINE"
          targetAxis      = "Y1"
          timeSeriesQuery = { prometheusQuery = q }
        }]
        yAxis = { label = lookup(chart, "unit", ""), scale = "LINEAR" }
      }
    })
  ]
}

resource "google_monitoring_dashboard" "health" {
  project = var.project_id
  dashboard_json = "{\"displayName\":${jsonencode("Santé de la plateforme (${var.env_name})")},\"gridLayout\":{\"columns\":\"2\",\"widgets\":[${join(",", local.widgets)}]}}"

  depends_on = [google_project_service.monitoring]
}
