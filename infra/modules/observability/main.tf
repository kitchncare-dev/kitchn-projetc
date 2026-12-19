# ---------------------------------------------------------------------------
# Observabilité (ADR 0016) : collecte, tableau de bord, règles d'alerte, notifications.
# Uniquement Google Cloud Monitoring et Cloud Logging ; métriques natives (les métriques métier viendront
# dans un second temps, nouvel ADR).
#
#   main.tf         API, canaux de notification
#   uptime.tf       tests de disponibilité (/health, /dbup, /api/health)
#   log-metrics.tf  métriques tirées des journaux (lignes ERROR)
#   dashboard.tf    tableau de bord de l'environnement
#   alerts.tf       règles d'alerte
# ---------------------------------------------------------------------------

resource "google_project_service" "monitoring" {
  project            = var.project_id
  service            = "monitoring.googleapis.com"
  disable_on_destroy = false
}

locals {
  api_host = trimsuffix(replace(var.api_url, "https://", ""), "/")
  web_host = trimsuffix(replace(var.web_url, "https://", ""), "/")

  # Identifiants des ressources dans les métriques Cloud SQL et Redis
  db_id    = "${var.project_id}:${var.db_instance_name}"
  redis_id = var.redis_instance_name

  channels = concat(
    [google_monitoring_notification_channel.email.id],
    google_monitoring_notification_channel.telegram[*].id,
    google_monitoring_notification_channel.sre_agent[*].id,
  )
}

# E-mail : secours si le pont Telegram est en panne (aucune vérification requise pour un canal e-mail)
resource "google_monitoring_notification_channel" "email" {
  project      = var.project_id
  display_name = "E-mail alertes (${var.env_name})"
  type         = "email"
  labels = {
    email_address = var.alert_email
  }
  depends_on = [google_project_service.monitoring]
}

# Telegram : route /alert du pont, protégée par une authentification Basic (mot de passe généré par
# le module telegram-bridge et rangé dans Secret Manager)
resource "google_monitoring_notification_channel" "telegram" {
  count        = var.enable_telegram ? 1 : 0
  project      = var.project_id
  display_name = "Telegram (${var.env_name})"
  type         = "webhook_basicauth"
  labels = {
    url      = var.telegram_webhook_url
    username = "monitoring"
  }
  sensitive_labels {
    password = var.telegram_webhook_password
  }
  depends_on = [google_project_service.monitoring]
}
