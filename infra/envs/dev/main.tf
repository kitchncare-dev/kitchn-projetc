terraform {
  required_version = ">= 1.6"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 6.0" }
    random = { source = "hashicorp/random", version = "~> 3.6" }
  }
  backend "gcs" {
    bucket = "kitchn-dev-tfstate"
    prefix = "terraform/state"
  }
}

provider "google" {
  project = "kitchn-dev-515310"
  region  = "europe-west9"
}

locals {
  # Antivirus des fichiers (ADR 0028) : passer à true APRÈS le premier déploiement réussi de file-scanner
  # (apps/file-scanner/README.md, « Mise en service »). false = les PDF restent visibles sans analyse, comme avant.
  file_scanner_enabled = false

  # Lecture des plaques (ADR 0030, apps/plate-reader/README.md) : created à true pour créer le
  # service, enabled à true APRÈS le premier déploiement réussi de plate-reader. false = saisie à la main.
  plate_reader_created = true
  plate_reader_enabled = true

  # Temps réel (SSE, ADR 0027). Allumé en dev le 2026-12-25. false = relevés périodiques, sans redéploiement
  # (docs/architecture/temps-reel-mise-en-service.md).
  realtime_enabled = true
}

module "app" {
  source        = "../../modules/app"
  project_id    = "kitchn-dev-515310"
  region        = "europe-west9"
  env_name      = "dev"
  db_tier       = "db-f1-micro"
  min_instances = 0
  max_instances = 3
  # Étape 2 de l'ADR 0005 : base sans IP publique (appliqué le 2026-12-01)
  db_public_ip  = false
  file_scanner_enabled = local.file_scanner_enabled
  plate_reader_created = local.plate_reader_created
  plate_reader_enabled = local.plate_reader_enabled
  # Texte des plaques au journal, pour améliorer les règles de lecture : dev seulement (ADR 0030)
  plate_reader_log_text = true
  realtime_enabled     = local.realtime_enabled
}

module "github_deploy" {
  source           = "../../modules/github-deploy"
  project_id       = "kitchn-dev-515310"
  region           = "europe-west9"
  env_name         = "dev"
  github_repo      = "kitchncare-dev/kitchn-projetc"
  github_subject_repo = "kitchncare-dev@359126054/kitchn-projetc@1465363100"
  runtime_sa_email = module.app.runtime_sa_email
  web_runtime_sa_email = module.app.web_runtime_sa_email
  artifact_repo_id = module.app.artifact_repo_id
  extra_runtime_sa_emails = merge(module.app.file_scanner_sa_emails, module.app.plate_reader_sa_emails)
}

# Pont Telegram -> GitHub (dev uniquement), voir ops/telegram-bridge/README.md
module "telegram_bridge" {
  source          = "../../modules/telegram-bridge"
  project_id      = "kitchn-dev-515310"
  region          = "europe-west9"
  github_repo     = "kitchncare-dev/kitchn-projetc"
  deploy_sa_email = module.github_deploy.deploy_service_account
  # Interrupteur /shutdown, /start_all
  sql_instance_name          = module.app.db_instance_name
  app_service_account_emails = [module.app.runtime_sa_email, module.app.web_runtime_sa_email]
  # Redis supprimé à l'arrêt, recréé au rallumage (dev uniquement, ADR 0024 : files sauvegardées en base)
  redis_instance_name  = module.app.redis_instance_name
  redis_create_spec    = module.app.redis_create_spec
  redis_auth_secret_id = module.app.redis_auth_secret_id
  artifact_repo_id     = module.app.artifact_repo_id
  # Agent SRE (lot 5) : diagnostics envoyés sur Telegram, approbations transmises à l'agent
  sre_agent_url             = local.sre_agent_service_account == "" ? "" : data.google_cloud_run_v2_service.sre_agent[0].uri
  sre_agent_audience        = local.sre_agent_service_account == "" ? "" : "sre-agent-approvals-dev"
  sre_agent_service_account = local.sre_agent_service_account
}

# Adresse de l'agent SRE (projet AIOps de dev), pour le pont Telegram
data "google_cloud_run_v2_service" "sre_agent" {
  count    = local.sre_agent_service_account == "" ? 0 : 1
  project  = "kitchn-aiops-dev-515310"
  location = "europe-west1"
  name     = "sre-agent"
}

# Actions correctives de l'agent SRE (lot 5, L2 validé par le propriétaire le 2026-12-20) : retour arrière et
# instances de my-api et my-web-app, retour arrière et redémarrage du worker, relance du job des signatures antivirus,
# palier de la base (2026-12-24), par le compte sre-remediation-sa du projet AIOps, après approbation sur Telegram.
# Couper : remediation_service_account = "".
module "sre_remediation" {
  source                      = "../../modules/sre-remediation"
  project_id                  = "kitchn-dev-515310"
  region                      = "europe-west9"
  remediation_service_account = local.sre_agent_service_account == "" ? "" : "sre-remediation-sa@kitchn-aiops-dev-515310.iam.gserviceaccount.com"
  services                    = ["my-api", "my-web-app", "my-api-worker"]
  jobs                        = [module.app.file_scanner_signatures_job]
  cloud_sql_instances         = [module.app.db_instance_name]
  runtime_service_accounts    = [module.app.runtime_sa_email, module.app.web_runtime_sa_email]
  artifact_repo_id            = module.app.artifact_repo_id
}

# Observabilité (ADR 0016) : tests de disponibilité, tableau de bord, alertes vers Telegram et e-mail.
# Appliquée d'abord en dev pour régler les seuils, puis en prod.
module "observability" {
  source              = "../../modules/observability"
  project_id          = "kitchn-dev-515310"
  env_name            = "dev"
  api_url             = module.app.api_url
  web_url             = module.app.web_url
  db_instance_name    = module.app.db_instance_name
  redis_instance_name = module.app.redis_instance_name
  alert_email         = "contact.kitchncare@gmail.com"

  # Moins de requêtes en dev : 2 tests x 3 régions toutes les 5 min (~1 700/jour au lieu de ~26 000).
  # /dbup suffit pour l'API (il passe par elle). Une panne est vue en 5 à 10 min.
  uptime_period  = "300s"
  uptime_regions = ["EUROPE", "USA_VIRGINIA", "USA_OREGON"]
  uptime_checks  = ["db", "web"]

  enable_telegram           = true
  telegram_webhook_url      = module.telegram_bridge.alert_webhook_url
  telegram_webhook_password = module.telegram_bridge.alert_webhook_password

  # Agent SRE : raccordé au projet AIOps de dev (infra/envs/aiops-dev/README.md, étape 5)
  sre_alerts_topic          = local.sre_alerts_topic
  sre_agent_service_account = local.sre_agent_service_account

  # Antivirus (ADR 0028)
  enable_file_scanner_alerts = local.file_scanner_enabled
}

locals {
  # Projet AIOps de dev (infra/envs/aiops-dev, sorties alerts_topic et agent_service_account), raccordé le
  # 2026-12-20 pour valider les lots 2 à 4. Mise en veille : remettre les deux valeurs à "" et appliquer
  # (infra/envs/aiops-dev/README.md, étape 7).
  sre_alerts_topic          = "projects/kitchn-aiops-dev-515310/topics/sre-alerts"
  sre_agent_service_account = "sre-agent-sa@kitchn-aiops-dev-515310.iam.gserviceaccount.com"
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
output "telegram_bridge_url" {
  value = module.telegram_bridge.bridge_url
}
