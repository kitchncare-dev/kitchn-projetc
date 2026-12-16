output "dashboard_id" {
  value = google_monitoring_dashboard.health.id
}

output "notification_channels" {
  value = local.channels
}
