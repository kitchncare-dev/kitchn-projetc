# ---------------------------------------------------------------------------
# Antivirus des fichiers déposés (ADR 0028) : fichier infecté, analyses en retard, signatures périmées.
# Rien n'est créé tant que enable_file_scanner_alerts = false.
# ---------------------------------------------------------------------------

locals {
  # Une clé = un repère écrit dans les journaux
  file_scanner_events = var.enable_file_scanner_alerts ? {
    file_infected = {
      service  = var.worker_service
      name     = "Fichier infecté bloqué"
      severity = "WARNING"
      doc      = "Un fichier déposé a été jugé infecté. Il est déjà bloqué pour tous et son déposant est prévenu. Vérifier : journal d'audit (file.infected), autres dépôts du même compte."
    }
    file_scan_late = {
      service  = var.worker_service
      name     = "Analyses antivirus en retard"
      severity = "ERROR"
      doc      = "Des PDF ou photos HEIC attendent leur analyse depuis plus d'une heure : ils restent cachés aux autres organisations. Vérifier : journaux de ${var.file_scanner_service} (démarrage, scan_failed), dernière exécution du job ${var.file_scanner_signatures_job}. Un seul fichier en échec répété est trop gros une fois décompressé."
    }
    clamav_signatures_stale = {
      service  = var.file_scanner_service
      name     = "Signatures antivirus périmées"
      severity = "ERROR"
      doc      = "Les signatures de ClamAV ont plus de 48 heures : un virus récent peut passer. Vérifier : exécutions et journaux du job ${var.file_scanner_signatures_job}, planification Cloud Scheduler du même nom."
    }
  } : {}
}

resource "google_logging_metric" "file_scanner" {
  for_each = local.file_scanner_events

  project     = var.project_id
  name        = each.key
  description = "${each.value.name} (ADR 0028)"
  filter      = <<-EOT
    resource.type="cloud_run_revision"
    AND resource.labels.service_name="${each.value.service}"
    AND (textPayload:"${each.key} " OR jsonPayload.message:"${each.key} ")
  EOT

  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "INT64"
    unit        = "1"
  }
}

resource "google_monitoring_alert_policy" "file_scanner" {
  for_each = local.file_scanner_events

  project      = var.project_id
  display_name = "[${local.env_label}] ${each.value.name}"
  combiner     = "OR"
  severity     = each.value.severity

  conditions {
    display_name = "Repère ${each.key} dans les journaux de ${each.value.service}"
    condition_threshold {
      filter          = "metric.type=\"logging.googleapis.com/user/${google_logging_metric.file_scanner[each.key].name}\" AND resource.type=\"cloud_run_revision\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0
      duration        = "0s"
      aggregations {
        alignment_period     = "300s"
        per_series_aligner   = "ALIGN_SUM"
        cross_series_reducer = "REDUCE_SUM"
      }
      trigger { count = 1 }
    }
  }

  documentation {
    content   = "${each.value.doc} Fiche : docs/architecture/procedures-incident.md, section 6."
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "3600s" }
  notification_channels = local.channels
}

resource "google_monitoring_alert_policy" "file_scanner_signatures_failed" {
  count        = var.enable_file_scanner_alerts ? 1 : 0
  project      = var.project_id
  display_name = "[${local.env_label}] Mise à jour des signatures antivirus échouée"
  combiner     = "OR"
  severity     = "WARNING"

  conditions {
    display_name = "Exécution en échec du Job ${var.file_scanner_signatures_job}"
    condition_prometheus_query_language {
      query    = "sum(increase(run_googleapis_com:job_completed_execution_count{monitored_resource=\"cloud_run_job\",job_name=\"${var.file_scanner_signatures_job}\",result=\"failed\"}[10m])) > 0"
      duration = "0s"
    }
  }

  documentation {
    content   = <<-EOT
      Le job ${var.file_scanner_signatures_job} a échoué. Les analyses continuent avec les signatures précédentes ; la planification réessaie 6 heures plus tard.
      Vérifier : journaux de l'exécution (téléchargement refusé par ClamAV, mémoire). Un échec isolé est sans gravité.
    EOT
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "3600s" }
  notification_channels = local.channels
}
