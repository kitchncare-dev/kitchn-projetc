# Qui surveille l'agent ? (ADR 0018, robustesse) Ces alertes partent directement par e-mail : elles ne passent
# jamais par l'agent, et les canaux humains de l'ADR 0016 restent en place dans les projets surveillés.

resource "google_monitoring_notification_channel" "email" {
  project      = var.project_id
  display_name = "E-mail surveillance de l'agent SRE (${var.env_name})"
  type         = "email"
  labels       = { email_address = var.alert_email }
  depends_on   = [google_project_service.apis]
}

locals {
  watchdog_channels = [google_monitoring_notification_channel.email.id]
  watchdog_doc      = "Agent SRE (${var.env_name}). Procédure : docs/architecture/aiops/README.md, section « Surveillance de l'agent ». Les canaux humains habituels (ADR 0016) restent la référence pendant la panne."
}

# 1. Rebut non vide : un message n'a pas pu être traité après 5 tentatives
resource "google_monitoring_alert_policy" "dead_letter" {
  project      = var.project_id
  display_name = "Agent SRE (${var.env_name}) : message d'alerte non traité"
  combiner     = "OR"
  severity     = "ERROR"

  conditions {
    display_name = "Rebut sre-alerts-dlq non vide"
    condition_threshold {
      filter          = "resource.type=\"pubsub_subscription\" AND resource.labels.subscription_id=\"${google_pubsub_subscription.dead_letter.name}\" AND metric.type=\"pubsub.googleapis.com/subscription/num_undelivered_messages\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0
      duration        = "0s"
      aggregations {
        alignment_period   = "300s"
        per_series_aligner = "ALIGN_MAX"
      }
    }
  }

  documentation {
    content   = "${local.watchdog_doc}\n\nLire les messages de l'abonnement sre-alerts-dlq-sub, corriger la cause, puis les republier sur sre-alerts."
    mime_type = "text/markdown"
  }
  notification_channels = local.watchdog_channels
}

# 2. Message en attente depuis plus de 10 minutes : l'agent ne répond plus
resource "google_monitoring_alert_policy" "backlog" {
  project      = var.project_id
  display_name = "Agent SRE (${var.env_name}) : alertes en attente depuis plus de 10 min"
  combiner     = "OR"
  severity     = "ERROR"

  conditions {
    display_name = "Âge du plus ancien message de sre-agent-sub"
    condition_threshold {
      filter          = "resource.type=\"pubsub_subscription\" AND resource.labels.subscription_id=\"${google_pubsub_subscription.agent.name}\" AND metric.type=\"pubsub.googleapis.com/subscription/oldest_unacked_message_age\""
      comparison      = "COMPARISON_GT"
      threshold_value = 600
      duration        = "0s"
      aggregations {
        alignment_period   = "300s"
        per_series_aligner = "ALIGN_MAX"
      }
    }
  }

  documentation {
    content   = "${local.watchdog_doc}\n\nVérifier le service sre-agent (révision, journaux) ; les alertes humaines de l'application ne dépendent pas de lui."
    mime_type = "text/markdown"
  }
  notification_channels = local.watchdog_channels
}

# 3. Erreurs de l'agent (journaux de gravité ERROR ou plus)
resource "google_logging_metric" "agent_errors" {
  project = var.project_id
  name    = "sre_agent_error_logs"
  filter  = <<-EOT
    resource.type="cloud_run_revision"
    AND resource.labels.service_name="${local.service_name}"
    AND severity>=ERROR
  EOT
  description = "Lignes de journal ERROR ou plus du service sre-agent"
  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "INT64"
    unit        = "1"
  }
}

resource "google_monitoring_alert_policy" "agent_errors" {
  project      = var.project_id
  display_name = "Agent SRE (${var.env_name}) : erreurs du service"
  combiner     = "OR"
  severity     = "WARNING"

  conditions {
    display_name = "Erreurs dans les journaux de sre-agent"
    condition_threshold {
      filter          = "resource.type=\"cloud_run_revision\" AND metric.type=\"logging.googleapis.com/user/${google_logging_metric.agent_errors.name}\""
      comparison      = "COMPARISON_GT"
      threshold_value = 0
      duration        = "0s"
      aggregations {
        alignment_period   = "300s"
        per_series_aligner = "ALIGN_SUM"
      }
    }
  }

  documentation {
    content   = local.watchdog_doc
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "3600s" }
  notification_channels = local.watchdog_channels
}

# 4. Battement absent : aucune fausse alerte de test enregistrée depuis 13 h (deux battements manqués)
resource "google_logging_metric" "heartbeat" {
  project = var.project_id
  name    = "sre_agent_heartbeat"
  filter  = <<-EOT
    resource.type="cloud_run_revision"
    AND resource.labels.service_name="${local.service_name}"
    AND jsonPayload.event="heartbeat_recorded"
  EOT
  description = "Battement enregistré par l'agent (toutes les 6 h)"
  metric_descriptor {
    metric_kind = "DELTA"
    value_type  = "INT64"
    unit        = "1"
  }
}

resource "google_monitoring_alert_policy" "heartbeat_missing" {
  project      = var.project_id
  display_name = "Agent SRE (${var.env_name}) : battement absent"
  combiner     = "OR"
  severity     = "ERROR"

  conditions {
    display_name = "Aucun battement depuis 13 h"
    condition_absent {
      filter   = "resource.type=\"cloud_run_revision\" AND metric.type=\"logging.googleapis.com/user/${google_logging_metric.heartbeat.name}\""
      duration = "46800s"
      aggregations {
        alignment_period   = "3600s"
        per_series_aligner = "ALIGN_SUM"
      }
    }
  }

  documentation {
    content   = "${local.watchdog_doc}\n\nLa chaîne Cloud Scheduler → sre-alerts → sre-agent → Firestore est coupée quelque part."
    mime_type = "text/markdown"
  }
  notification_channels = local.watchdog_channels
}
