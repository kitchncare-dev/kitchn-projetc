# Chaîne d'alertes (plan, phase 2) : Monitoring des projets surveillés → sre-alerts → push OIDC → sre-agent.
# Messages non traités après 5 tentatives : sre-alerts-dlq (alerte directe, watchdog.tf).

locals {
  pubsub_service_agent = "serviceAccount:service-${data.google_project.this.number}@gcp-sa-pubsub.iam.gserviceaccount.com"
}

resource "google_pubsub_topic" "alerts" {
  project                    = var.project_id
  name                       = "sre-alerts"
  labels                     = local.labels
  message_retention_duration = "604800s"
  depends_on                 = [google_project_service.apis]
}

resource "google_pubsub_topic" "dead_letter" {
  project    = var.project_id
  name       = "sre-alerts-dlq"
  labels     = local.labels
  depends_on = [google_project_service.apis]
}

# Les messages du rebut sont gardés 7 jours pour être lus par un humain
resource "google_pubsub_subscription" "dead_letter" {
  project                    = var.project_id
  name                       = "sre-alerts-dlq-sub"
  topic                      = google_pubsub_topic.dead_letter.id
  labels                     = local.labels
  ack_deadline_seconds       = 60
  message_retention_duration = "604800s"
  expiration_policy { ttl = "" }
}

resource "google_pubsub_subscription" "agent" {
  project              = var.project_id
  name                 = "sre-agent-sub"
  topic                = google_pubsub_topic.alerts.id
  labels               = local.labels
  ack_deadline_seconds = 60
  expiration_policy { ttl = "" }

  push_config {
    push_endpoint = "${google_cloud_run_v2_service.agent.uri}/pubsub/alerts"
    oidc_token {
      service_account_email = google_service_account.push.email
      audience              = local.push_audience
    }
  }

  retry_policy {
    minimum_backoff = "10s"
    maximum_backoff = "300s"
  }

  dead_letter_policy {
    dead_letter_topic     = google_pubsub_topic.dead_letter.id
    max_delivery_attempts = 5
  }
}

# Agent de service Pub/Sub : publier dans le rebut et accuser les messages de l'abonnement principal
resource "google_pubsub_topic_iam_member" "dlq_publisher" {
  project = var.project_id
  topic   = google_pubsub_topic.dead_letter.name
  role    = "roles/pubsub.publisher"
  member  = local.pubsub_service_agent
}

resource "google_pubsub_subscription_iam_member" "dlq_subscriber" {
  project      = var.project_id
  subscription = google_pubsub_subscription.agent.name
  role         = "roles/pubsub.subscriber"
  member       = local.pubsub_service_agent
}

# Agent de notification Monitoring de chaque projet surveillé : publier sur sre-alerts (et rien d'autre)
resource "google_pubsub_topic_iam_member" "monitoring_publishers" {
  for_each = { for p in var.monitored_projects : p.project_id => p }
  project  = var.project_id
  topic    = google_pubsub_topic.alerts.name
  role     = "roles/pubsub.publisher"
  member   = "serviceAccount:service-${each.value.project_number}@gcp-sa-monitoring-notification.iam.gserviceaccount.com"
}

# Battement quotidien (ADR 0018, robustesse) : une fausse alerte marquée « heartbeat » traverse toute la chaîne.
# L'agent l'enregistre ; son absence pendant 26 h déclenche une alerte directe (watchdog.tf).
resource "google_service_account" "scheduler" {
  project      = var.project_id
  account_id   = "sre-heartbeat-sa"
  display_name = "Battement quotidien de l'agent SRE (${var.env_name})"
  depends_on   = [google_project_service.apis]
}

resource "google_pubsub_topic_iam_member" "heartbeat_publisher" {
  project = var.project_id
  topic   = google_pubsub_topic.alerts.name
  role    = "roles/pubsub.publisher"
  member  = "serviceAccount:${google_service_account.scheduler.email}"
}

resource "google_cloud_scheduler_job" "heartbeat" {
  project   = var.project_id
  region    = var.region
  name      = "sre-heartbeat"
  schedule  = var.heartbeat_schedule
  time_zone = "Europe/Paris"

  pubsub_target {
    topic_name = google_pubsub_topic.alerts.id
    data       = base64encode(jsonencode({ kind = "heartbeat", source = "cloud-scheduler" }))
    attributes = { kind = "heartbeat" }
  }

  depends_on = [google_project_service.apis]
}
