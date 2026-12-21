output "bridge_url" {
  value = google_cloud_run_v2_service.bridge.uri
}

# Alertes Cloud Monitoring (ADR 0016) : URL et mot de passe donnés au canal de notification « webhook »
output "alert_webhook_url" {
  value = "${google_cloud_run_v2_service.bridge.uri}/alert"
}

output "alert_webhook_password" {
  value     = random_password.alert_webhook.result
  sensitive = true
}

output "service_account_email" {
  value = google_service_account.bridge.email
}
