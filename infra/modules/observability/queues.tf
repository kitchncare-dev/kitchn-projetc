# ---------------------------------------------------------------------------
# Files de tâches (ADR 0024, couche 1b) : battement des balayages du worker.
# Le worker écrit « sweep_completed queue=<file> job=<tâche> » après chaque tâche périodique réussie
# (apps/api/src/core/queue/scheduler-guard.ts). Si les balayages d'une minute s'arrêtent (Redis vidé et
# planifications non recréées, Redis injoignable, worker bloqué), l'alerte part au bout de 10 minutes.
# Les tâches quotidiennes et la relance des interventions (toutes les 5 min) ne sont pas surveillées ici.
# ---------------------------------------------------------------------------

resource "google_logging_metric" "worker_sweeps" {
  project = var.project_id
  name    = "worker_sweeps_completed"
  filter  = <<-EOT
    resource.type="cloud_run_revision"
    AND resource.labels.service_name="${var.worker_service}"
    AND textPayload:"sweep_completed"
  EOT

  description = "Balayages périodiques terminés par le worker, par tâche"

  metric_descriptor {
    metric_kind  = "DELTA"
    value_type   = "INT64"
    unit         = "1"
    display_name = "Balayages du worker"
    labels {
      key         = "job"
      value_type  = "STRING"
      description = "Tâche périodique BullMQ"
    }
  }

  label_extractors = {
    job = "REGEXP_EXTRACT(textPayload, \"job=([a-z-]+)\")"
  }
}

resource "google_monitoring_alert_policy" "sweep_heartbeat" {
  count        = var.enable_sweep_heartbeat_alert ? 1 : 0
  project      = var.project_id
  display_name = "[${local.env_label}] Balayages du worker arrêtés"
  combiner     = "OR"
  severity     = "CRITICAL"

  conditions {
    display_name = "Aucun balayage d'une minute depuis ${var.sweep_heartbeat_absence}"
    condition_absent {
      filter   = "metric.type=\"logging.googleapis.com/user/${google_logging_metric.worker_sweeps.name}\" AND resource.type=\"cloud_run_revision\" AND metric.label.job=one_of(\"quotes-sweep\", \"dispatch-sweep\", \"arrival-watch\")"
      duration = var.sweep_heartbeat_absence
      aggregations {
        alignment_period     = "300s"
        per_series_aligner   = "ALIGN_SUM"
        cross_series_reducer = "REDUCE_SUM"
        group_by_fields      = ["metric.label.job"]
      }
      trigger { count = 1 }
    }
  }

  documentation {
    content   = <<-EOT
      Un balayage d'une minute du worker (délais des devis, vagues de diffusion ou surveillance de l'arrivée) ne s'exécute plus.
      Conséquence : délais non appliqués, diffusions figées.
      Vérifier dans l'ordre :
      1. le worker (${var.worker_service}) tourne et ne redémarre pas en boucle ;
      2. Redis (${var.redis_instance_name}) répond : mémoire, maintenance ou redémarrage récent ;
      3. les journaux « scheduler_restored » : les planifications sont recréées seules en 5 minutes au plus ;
      4. sinon, redémarrer le worker (nouvelle révision) : il recrée toutes ses planifications au démarrage.
    EOT
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "1800s" }
  notification_channels = local.channels
}
