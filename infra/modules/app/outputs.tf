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

# Configuration de l'instance Redis au format de l'API Memorystore (instances.create) : le pont Telegram la
# recrée à l'identique au rallumage de l'environnement (/start_all), après l'avoir supprimée à l'arrêt.
output "redis_create_spec" {
  value = jsonencode({
    displayName           = google_redis_instance.queues.display_name
    tier                  = google_redis_instance.queues.tier
    memorySizeGb          = google_redis_instance.queues.memory_size_gb
    redisVersion          = google_redis_instance.queues.redis_version
    authorizedNetwork     = google_compute_network.vpc.id
    connectMode           = google_redis_instance.queues.connect_mode
    authEnabled           = google_redis_instance.queues.auth_enabled
    transitEncryptionMode = google_redis_instance.queues.transit_encryption_mode
    redisConfigs          = google_redis_instance.queues.redis_configs
    persistenceConfig = var.redis_rdb_snapshot_period == "" ? tomap({ persistenceMode = "DISABLED" }) : tomap({
      persistenceMode   = "RDB"
      rdbSnapshotPeriod = var.redis_rdb_snapshot_period
    })
  })
}

output "redis_auth_secret_id" {
  value = google_secret_manager_secret.redis_auth.secret_id
}

# Comptes de l'antivirus (ADR 0028), que le compte de déploiement doit pouvoir utiliser pour publier leur image
output "file_scanner_sa_emails" {
  value = {
    service    = google_service_account.file_scanner.email
    signatures = google_service_account.file_scanner_signatures.email
  }
}

# Image déployée par GitHub elle aussi (module github-deploy)
output "plate_reader_sa_emails" {
  value = { for sa in google_service_account.plate_reader : "plate_reader" => sa.email }
}

# Job relançable par l'agent SRE (module sre-remediation)
output "file_scanner_signatures_job" {
  value = google_cloud_run_v2_job.file_scanner_signatures.name
}
