variable "project_id" { type = string }
variable "region" { type = string }

variable "github_repo" {
  description = "Dépôt GitHub sur lequel le bridge crée les issues (propriétaire/nom)"
  type        = string
}

# Interrupteur de l'environnement (/shutdown, /start_all, /etat) : ressources que le bridge peut éteindre
variable "sql_instance_name" {
  description = "Instance Cloud SQL arrêtée / démarrée par l'interrupteur"
  type        = string
}

variable "switchable_services" {
  description = "Services Cloud Run (API, front, worker) fermés / rouverts par l'interrupteur"
  type        = list(string)
  default     = ["my-api", "my-web-app", "my-api-worker"]
}

variable "app_service_account_emails" {
  description = "Comptes de service de ces services : le bridge doit pouvoir agir en leur nom pour les modifier"
  type        = list(string)
}

variable "deploy_sa_email" {
  description = "Compte de service de déploiement GitHub (sa-deploy-dev), autorisé à déployer le bridge"
  type        = string
}
