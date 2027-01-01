terraform {
  required_version = ">= 1.6"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
  backend "gcs" {
    bucket = "kitchn-prod-tfstate"
    prefix = "terraform/state"
  }
}

provider "google" {
  project = "kitchn-prod-515310"
  region  = "europe-west9"
}

locals {
  # Antivirus des fichiers (ADR 0028) : passer à true APRÈS le premier déploiement réussi de file-scanner
  # (apps/file-scanner/README.md, « Mise en service »). false = les PDF restent visibles sans analyse, comme avant.
  file_scanner_enabled = false

  # Lecture des plaques (ADR 0030, apps/plate-reader/README.md) : created à true une fois le quota de carte graphique
  # obtenu, enabled à true APRÈS le premier déploiement réussi de plate-reader. false = saisie à la main.
  plate_reader_created = false
  plate_reader_enabled = false

  # Temps réel (SSE, ADR 0027). À allumer après l'essai en dev. false = relevés périodiques, sans redéploiement
  # (docs/architecture/temps-reel-mise-en-service.md).
  realtime_enabled = false
}

module "app" {
  source        = "../../modules/app"
  project_id    = "kitchn-prod-515310"
  region        = "europe-west9"
  env_name      = "prod"
  db_tier       = "db-f1-micro"
  min_instances = 1
  max_instances = 3
  # Étape 2 de l'ADR 0005 : base sans IP publique, comme en dev
  db_public_ip  = false
  file_scanner_enabled = local.file_scanner_enabled
  plate_reader_created = local.plate_reader_created
  plate_reader_enabled = local.plate_reader_enabled
  realtime_enabled     = local.realtime_enabled
}

# Observabilité (ADR 0016). Pour l'instant, la prod sert à éprouver les mesures et les scénarios
# d'alerte : réglage au plus économique (2 tests x 3 régions toutes les 15 min, environ 600 requêtes/jour).
# Repasser à uptime_period = "60s" et uptime_regions = [] (toutes) quand la prod aura du trafic réel.
# Alertes par e-mail seulement : le pont Telegram vit dans le projet dev.
module "observability" {
  source              = "../../modules/observability"
  project_id          = "kitchn-prod-515310"
  env_name            = "prod"
  api_url             = module.app.api_url
  web_url             = module.app.web_url
  db_instance_name    = module.app.db_instance_name
  redis_instance_name = module.app.redis_instance_name
  alert_email         = "contact.kitchncare@gmail.com"

  uptime_period  = "900s"
  uptime_regions = ["EUROPE", "USA_VIRGINIA", "USA_OREGON"]
  uptime_checks  = ["db", "web"]

  # Antivirus (ADR 0028)
  enable_file_scanner_alerts = local.file_scanner_enabled
}

module "github_deploy" {
  source           = "../../modules/github-deploy"
  project_id       = "kitchn-prod-515310"
  region           = "europe-west9"
  env_name         = "prod"   # corrigé : c'était "dev" par erreur
  github_repo      = "kitchncare-dev/kitchn-projetc"
  github_subject_repo = "kitchncare-dev@359126054/kitchn-projetc@1465363100"
  runtime_sa_email = module.app.runtime_sa_email
  web_runtime_sa_email = module.app.web_runtime_sa_email
  artifact_repo_id = module.app.artifact_repo_id
  extra_runtime_sa_emails = merge(module.app.file_scanner_sa_emails, module.app.plate_reader_sa_emails)
}

output "wif_provider" {
  value = module.github_deploy.workload_identity_provider
}
output "deploy_sa" {
  value = module.github_deploy.deploy_service_account
}
output "api_url" {
  value = module.app.api_url
}
output "web_url" {
  value = module.app.web_url
}
output "files_bucket" {
  value = module.app.files_bucket
}
output "monitoring_dashboard" {
  value = module.observability.dashboard_id
}
