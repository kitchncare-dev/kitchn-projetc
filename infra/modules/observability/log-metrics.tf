# ---------------------------------------------------------------------------
# Métriques tirées des journaux Cloud Run.
# Limite connue (ADR 0016) : l'API écrit des journaux texte (logger NestJS) ; Cloud Run classe en ERROR ce qui
# sort sur stderr. Des journaux JSON structurés rendront ce comptage plus précis (chantier séparé).
# ---------------------------------------------------------------------------

resource "google_logging_metric" "error_logs" {
  project = var.project_id
  name    = "app_error_logs"
  filter  = <<-EOT
    resource.type="cloud_run_revision"
    AND resource.labels.service_name=("${var.api_service}" OR "${var.web_service}" OR "${var.worker_service}")
    AND severity>=ERROR
  EOT

  description = "Lignes de journal de gravité ERROR ou plus, par service (API, front, worker)"

  metric_descriptor {
    metric_kind  = "DELTA"
    value_type   = "INT64"
    unit         = "1"
    display_name = "Erreurs dans les journaux"
    labels {
      key         = "service_name"
      value_type  = "STRING"
      description = "Service Cloud Run"
    }
  }

  label_extractors = {
    service_name = "EXTRACT(resource.labels.service_name)"
  }
}

# Durée des requêtes de l'API, tirée des journaux de requêtes de Cloud Run, SANS le flux temps réel (ADR 0027) : il
# reste ouvert 4 minutes par construction. La métrique intégrée (run.googleapis.com/request_latencies) ne distingue
# pas les routes : elle compterait chaque flux comme une requête très lente.
resource "google_logging_metric" "api_latency" {
  project     = var.project_id
  name        = "api_request_latency"
  description = "Durée des requêtes de l'API en secondes, hors flux temps réel (ADR 0027)"
  filter      = <<-EOT
    resource.type="cloud_run_revision"
    AND resource.labels.service_name="${var.api_service}"
    AND logName="projects/${var.project_id}/logs/run.googleapis.com%2Frequests"
    AND NOT httpRequest.requestUrl:"/v1/me/events"
  EOT

  value_extractor = "EXTRACT(httpRequest.latency)"

  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "DISTRIBUTION"
    unit        = "s"
  }

  # De 10 ms à environ 11 min, par pas de 25 % : assez fin autour du seuil d'alerte
  bucket_options {
    exponential_buckets {
      num_finite_buckets = 50
      growth_factor      = 1.25
      scale              = 0.01
    }
  }
}
