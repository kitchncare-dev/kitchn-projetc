variable "project_id" { type = string }
variable "env_name" { type = string }

# ---------------- Ce qui est surveillé (sorties du module app) ----------------

variable "api_url" {
  description = "URL publique de my-api (https://…), pour les tests de disponibilité /health et /dbup"
  type        = string
}

variable "web_url" {
  description = "URL publique de my-web-app (https://…), pour le test de disponibilité /api/health"
  type        = string
}

variable "db_instance_name" {
  description = "Instance Cloud SQL (métriques CPU, mémoire, disque)"
  type        = string
}

variable "redis_instance_name" {
  description = "Instance Memorystore Redis (métrique mémoire)"
  type        = string
}

variable "api_service" {
  type    = string
  default = "my-api"
}

variable "web_service" {
  type    = string
  default = "my-web-app"
}

variable "worker_service" {
  type    = string
  default = "my-api-worker"
}

variable "migrate_job" {
  type    = string
  default = "my-api-migrate"
}

# ---------------- Notifications ----------------

variable "alert_email" {
  description = "Adresse qui reçoit les alertes (secours si Telegram est indisponible)"
  type        = string
}

variable "enable_telegram" {
  description = "Envoyer aussi les alertes sur Telegram (pont existant, dev uniquement pour l'instant)"
  type        = bool
  default     = false
}

variable "telegram_webhook_url" {
  description = "Route /alert du pont Telegram (si enable_telegram)"
  type        = string
  default     = ""
}

variable "telegram_webhook_password" {
  description = "Mot de passe (authentification Basic) attendu par la route /alert du pont"
  type        = string
  default     = ""
  sensitive   = true
}

# ---------------- Seuils (ajustés par environnement après une ou deux semaines) ----------------

variable "error_ratio_threshold" {
  description = "Part de réponses 5xx de l'API au-delà de laquelle on alerte (0,05 = 5 %)"
  type        = number
  default     = 0.05
}

variable "error_ratio_min_requests" {
  description = "Nombre minimal de requêtes sur 5 min pour juger le taux de 5xx (évite les alertes à faible trafic)"
  type        = number
  default     = 20
}

variable "latency_p95_ms" {
  description = "Latence p95 de l'API (ms) au-delà de laquelle on alerte"
  type        = number
  default     = 2000
}

variable "error_logs_threshold" {
  description = "Lignes ERROR par service sur 5 min au-delà desquelles on alerte"
  type        = number
  default     = 20
}
