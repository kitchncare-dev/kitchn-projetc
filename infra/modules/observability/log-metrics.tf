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
