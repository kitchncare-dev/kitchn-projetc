variable "project_id" {
  type        = string
  description = "Projet AIOps de l'environnement (ADR 0018 : un projet AIOps par environnement)"
}

variable "env_name" {
  type        = string
  description = "dev, staging ou prod"
}

variable "region" {
  type        = string
  description = "Région de l'agent : une autre que celle de l'application (ADR 0018, robustesse)"
  default     = "europe-west1"
}

variable "firestore_location" {
  type        = string
  description = "Emplacement Firestore : multi-région européenne (ADR 0018, robustesse)"
  default     = "eur3"
}

variable "monitored_projects" {
  type = list(object({
    project_id     = string
    project_number = string
  }))
  description = "Projets de l'application surveillés par cet agent. Leur agent de notification Monitoring peut publier sur sre-alerts."
  default     = []
}

variable "alert_email" {
  type        = string
  description = "Adresse qui reçoit les alertes de surveillance de l'agent lui-même (elles ne passent jamais par l'agent)"
}

variable "autonomy_level" {
  type        = string
  description = "Niveau d'autonomie forcé par la configuration (ADR 0020, deuxième niveau de l'interrupteur). Lot 2 : L1 seulement."
  default     = "L1"
  validation {
    condition     = contains(["L1"], var.autonomy_level)
    error_message = "Seul le niveau L1 (observation) existe tant que les ADR 0020 à 0022 ne sont pas acceptés."
  }
}

variable "max_instances" {
  type    = number
  default = 2
}

variable "heartbeat_schedule" {
  type        = string
  description = "Battement : fausse alerte de test publiée sur sre-alerts (cron, fuseau Europe/Paris), toutes les 6 h"
  default     = "17 */6 * * *"
}

variable "github_repo" {
  type        = string
  description = "Dépôt autorisé à déployer l'image de l'agent (Workload Identity Federation). Vide : pas d'accès GitHub."
  default     = ""
}

variable "github_subject_repo" {
  type        = string
  description = "Partie du sub OIDC entre 'repo:' et ':environment:', ex. org@ID/repo@ID (même valeur que le module github-deploy)"
  default     = ""
}

# --- Lot 3 : diagnostic par le modèle (ADR 0019) ---

variable "llm_model" {
  type        = string
  description = "Identifiant du modèle Gemini sur Vertex AI, choisi par le propriétaire. Vide : diagnostic désactivé (l'agent enregistre seulement l'incident)."
  default     = ""
  validation {
    condition     = can(regex("^([a-z0-9][a-z0-9.@-]{0,80})?$", var.llm_model))
    error_message = "Identifiant de modèle invalide."
  }
}

variable "llm_location" {
  type        = string
  description = "Région Vertex AI du modèle (europe-west1 par défaut ; \"global\" traite hors d'Europe, décision du propriétaire, ADR 0019)"
  default     = "europe-west1"
}

variable "llm_max_output_tokens" {
  type    = number
  default = 2048
}

variable "llm_daily_max_calls" {
  type        = number
  description = "Plafond d'appels au modèle par jour (UTC) ; au-delà, l'incident est enregistré sans diagnostic"
  default     = 40
}

variable "llm_daily_max_tokens" {
  type    = number
  default = 400000
}

variable "diagnosis_budget_ms" {
  type        = number
  description = "Délai maximal du diagnostic, collecte comprise (doit rester sous le délai d'accusé de Pub/Sub, 120 s)"
  default     = 45000
  validation {
    condition     = var.diagnosis_budget_ms >= 5000 && var.diagnosis_budget_ms <= 100000
    error_message = "Entre 5 000 et 100 000 ms."
  }
}

variable "app_region" {
  type        = string
  description = "Région des services Cloud Run de l'application surveillée"
  default     = "europe-west9"
}

variable "cloud_run_services" {
  type        = list(string)
  description = "Services Cloud Run que le modèle peut citer comme cible"
  default     = ["my-api", "my-web-app"]
}

variable "cloud_sql_instances" {
  type        = list(string)
  description = "Instances Cloud SQL que le modèle peut citer comme cible"
  default     = []
}
