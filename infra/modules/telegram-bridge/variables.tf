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

# Redis (Memorystore) : supprimé à l'arrêt, recréé au rallumage (dev uniquement : les files sont perdues, hormis
# la sauvegarde en base de l'ADR 0024). Vide : Redis n'est pas touché par l'interrupteur.
variable "redis_instance_name" {
  description = "Instance Memorystore supprimée / recréée par l'interrupteur (vide : non gérée)"
  type        = string
  default     = ""
}

variable "redis_create_spec" {
  description = "Configuration de recréation (sortie redis_create_spec du module app, JSON de l'API Memorystore)"
  type        = string
  default     = ""
}

variable "redis_auth_secret_id" {
  description = "Secret du mot de passe Redis (redis-auth), auquel le bridge ajoute une version après recréation"
  type        = string
  default     = ""
}

# Agent SRE (lot 5) : diagnostics reçus de l'agent (/sre/notify) et approbations transmises. Vides : désactivé.
variable "sre_agent_url" {
  type    = string
  default = ""
}

variable "sre_agent_audience" {
  description = "Audience des jetons envoyés à l'agent (sortie approval_audience du module sre-agent)"
  type        = string
  default     = ""
}

variable "sre_agent_service_account" {
  description = "Compte sre-agent-sa : seul autorisé à envoyer des diagnostics au bridge"
  type        = string
  default     = ""
}

variable "artifact_repo_id" {
  description = "Dépôt d'images de l'application : modifier le modèle de révision (worker, variables Redis) crée une révision, ce qui exige de lire son image"
  type        = string
}
