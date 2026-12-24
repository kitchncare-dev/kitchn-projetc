# ---------------------------------------------------------------------------
# Projet AIOps de dev (ADR 0018) : sert à tester la chaîne d'alertes et les workflows, puis reste INACTIF
# (interrupteur activé, canal Pub/Sub retiré du projet de dev, 0 instance).
# Préparation du projet (à faire une fois, par un humain) : README.md de ce dossier.
# ---------------------------------------------------------------------------

terraform {
  required_version = ">= 1.6"
  required_providers {
    google = { source = "hashicorp/google", version = "~> 6.0" }
  }
  backend "gcs" {
    # Bucket d'état créé à la préparation du projet (README.md, étape 2), le 2026-12-20
    bucket = "kitchn-aiops-dev-515310-tfstate"
    prefix = "terraform/state"
  }
}

locals {
  # Projet créé à la préparation (README.md, étape 1), le 2026-12-20
  project_id = "kitchn-aiops-dev-515310"
}

provider "google" {
  project = local.project_id
  region  = "europe-west1"
}

# Pont Telegram du projet de dev (diagnostics envoyés au propriétaire, approbations)
data "google_cloud_run_v2_service" "telegram_bridge" {
  project  = "kitchn-dev-515310"
  location = "europe-west9"
  name     = "telegram-bridge"
}

# Numéro du projet de l'application surveillé (agent de notification Monitoring)
data "google_project" "app_dev" {
  project_id = "kitchn-dev-515310"
}

module "sre_agent" {
  source      = "../../modules/sre-agent"
  project_id  = local.project_id
  env_name    = "dev"
  alert_email = "contact.kitchncare@gmail.com"

  # Projet de l'application surveillé par cet agent
  monitored_projects = [
    { project_id = data.google_project.app_dev.project_id, project_number = data.google_project.app_dev.number },
  ]

  # Lot 3 : diagnostic par Gemini (ADR 0019). Aucun Gemini n'est servi en Europe pour ce projet (essai du
  # 2026-12-20 sur europe-west1, europe-west4, europe-west9 et eu) : point d'accès GLOBAL, accepté par le
  # propriétaire pour le dev seulement (métriques et journaux de composants de dev, sans donnée de personne).
  # Prod (ADR 0019, décision du 2026-12-19) : Gemini jusqu'au lancement, puis Claude sur Vertex AI ; la région du
  # point d'accès de la prod se décide avec cette bascule. Couper le diagnostic : llm_model = "".
  llm_model           = "gemini-3.8-flash"
  llm_location        = "global"
  # Lot 3 bis : l'enquête du modèle (jusqu'à 6 lectures) allonge le diagnostic ; 90 s restent sous le délai
  # d'accusé de Pub/Sub et de Cloud Run (120 s)
  diagnosis_budget_ms = 90000
  cloud_sql_instances = ["monapp-dev-db"]

  # Lot 5 : L2 en dev, validé par le propriétaire le 2026-12-20 : diagnostics sur Telegram, exécution par workflow
  # seulement après « Approuver » sur Telegram (interrupteur désactivé par /sre_on). Revenir en observation :
  # autonomy_level = "L1" (ou /sre_off, effet immédiat).
  autonomy_level         = "L2"
  bridge_url             = data.google_cloud_run_v2_service.telegram_bridge.uri
  bridge_service_account = "sa-telegram-bridge@kitchn-dev-515310.iam.gserviceaccount.com"
  remediation_project_id = data.google_project.app_dev.project_id
  remediation_targets    = ["my-api", "my-web-app"]
  # Runbooks du 2026-12-24 (ADR 0021), toujours approuvés sur Telegram. Droits : module sre_remediation d'envs/dev.
  worker_targets = ["my-api-worker"]
  job_targets    = ["file-scanner-signatures"]
  sql_targets    = ["monapp-dev-db"]

  github_repo         = "kitchncare-dev/kitchn-projetc"
  github_subject_repo = "kitchncare-dev@359126054/kitchn-projetc@1465363100"
}

output "agent_service_account" {
  value = module.sre_agent.agent_service_account
}
output "alerts_topic" {
  value = module.sre_agent.alerts_topic
}
output "agent_url" {
  value = module.sre_agent.agent_url
}
output "image_repository" {
  value = module.sre_agent.image_repository
}
output "wif_provider" {
  value = module.sre_agent.wif_provider
}
output "deploy_service_account" {
  value = module.sre_agent.deploy_service_account
}
output "remediation_service_account" {
  value = module.sre_agent.remediation_service_account
}
