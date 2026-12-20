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
  # La prod n'est pas décidée. Couper le diagnostic : llm_model = "".
  llm_model           = "gemini-3.8-flash"
  llm_location        = "global"
  # Lot 3 bis : l'enquête du modèle (jusqu'à 6 lectures) allonge le diagnostic ; 90 s restent sous le délai
  # d'accusé de Pub/Sub et de Cloud Run (120 s)
  diagnosis_budget_ms = 90000
  cloud_sql_instances = ["monapp-dev-db"]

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
