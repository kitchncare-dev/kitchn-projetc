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
  description = "Niveau d'autonomie forcé par la configuration (ADR 0020, deuxième niveau de l'interrupteur). L1 : observation ; L2 : exécution après approbation sur Telegram (lot 5)."
  default     = "L1"
  validation {
    condition     = contains(["L1", "L2"], var.autonomy_level)
    error_message = "L1 ou L2 seulement : L3 (exécution sans approbation) n'est pas validé."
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

variable "verify_schedule" {
  type        = string
  description = "Top de vérification après action publié sur sre-alerts (cron, fuseau Europe/Paris), toutes les 5 min"
  default     = "*/5 * * * *"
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

# ---------------------------------------------------------------------------
# Lot 5 : notification sur Telegram, approbation (L2) et exécution par workflow
# ---------------------------------------------------------------------------
variable "bridge_url" {
  type        = string
  description = "Adresse du pont Telegram (projet de l'application) : diagnostics envoyés au propriétaire. Vide : aucun envoi."
  default     = ""
}

variable "bridge_service_account" {
  type        = string
  description = "Compte du pont Telegram, seul autorisé à transmettre approbations et commandes. Vide : routes fermées."
  default     = ""
}

variable "remediation_project_id" {
  type        = string
  description = "Projet de l'application où les workflows agissent (compte sre-remediation-sa). Vide : aucun workflow, comptes d'exécution désactivés."
  default     = ""
}

variable "remediation_targets" {
  type        = list(string)
  description = "Services Cloud Run que les workflows peuvent modifier (même liste que policies/permissions.yaml et que les droits de sre-remediation-sa)"
  default     = ["my-api", "my-web-app"]
}

# Listes vides par défaut (staging, prod) : même listes que policies/permissions.yaml et que le module sre-remediation.

variable "worker_targets" {
  type        = list(string)
  description = "Services sans trafic que les workflows peuvent redémarrer ou ramener à la révision précédente (worker, dev seulement)"
  default     = []
}

variable "job_targets" {
  type        = list(string)
  description = "Jobs Cloud Run que le workflow sre-cloud-run-job peut relancer"
  default     = []
}

variable "sql_targets" {
  type        = list(string)
  description = "Instances Cloud SQL dont le workflow sre-cloud-sql-scale peut augmenter le palier"
  default     = []
}
