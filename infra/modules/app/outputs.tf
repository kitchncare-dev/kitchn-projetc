output "runtime_sa_email" {
  value = google_service_account.runtime.email
}

output "web_runtime_sa_email" {
  value = google_service_account.web_runtime.email
}

output "artifact_repo_id" {
  value = google_artifact_registry_repository.images.repository_id
}

output "api_url" {
  value = google_cloud_run_v2_service.my_api.uri
}

output "web_url" {
  value = google_cloud_run_v2_service.my_web_app.uri
}

output "db_instance_name" {
  value = google_sql_database_instance.db.name
}

output "db_private_ip" {
  value = google_sql_database_instance.db.private_ip_address
}

output "db_runtime_iam_user" {
  value = google_sql_user.runtime_iam.name
}

output "files_bucket" {
  value = google_storage_bucket.files.name
}

output "redis_host" {
  value = google_redis_instance.queues.host
}

output "web_app_url_for_emails" {
  value = local.web_app_url
}

output "redis_instance_name" {
  value = google_redis_instance.queues.name
}
