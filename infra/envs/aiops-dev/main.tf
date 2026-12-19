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
    # À remplacer : bucket d'état créé à la préparation du projet (README.md, étape 2)
    bucket = "kitchn-aiops-dev-tfstate"
    prefix = "terraform/state"
  }
}

locals {
  # À remplacer par l'identifiant réel du projet créé à la préparation (README.md, étape 1)
  project_id = "kitchn-aiops-dev"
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

  # Lot 3 : diagnostic par Gemini. Laisser vide tant que le propriétaire n'a pas choisi le modèle.
  llm_model           = ""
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
