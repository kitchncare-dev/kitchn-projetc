output "agent_service_account" {
  value = google_service_account.agent.email
}

output "alerts_topic" {
  description = "Sujet à donner au canal de notification Pub/Sub des projets surveillés"
  value       = google_pubsub_topic.alerts.id
}

output "agent_url" {
  value = google_cloud_run_v2_service.agent.uri
}

output "image_repository" {
  value = "${var.region}-docker.pkg.dev/${var.project_id}/${google_artifact_registry_repository.images.repository_id}"
}

output "wif_provider" {
  value = local.github_enabled ? google_iam_workload_identity_pool_provider.github[0].name : null
}

output "deploy_service_account" {
  value = local.github_enabled ? google_service_account.deploy[0].email : null
}

output "remediation_service_account" {
  description = "Compte des actions correctives : ses droits sont posés dans le projet surveillé (module sre-remediation)"
  value       = google_service_account.remediation.email
}

output "approval_audience" {
  value = local.approval_audience
}
