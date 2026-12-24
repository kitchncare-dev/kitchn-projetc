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

# ---------------- Tests de disponibilité ----------------

variable "uptime_period" {
  description = "Fréquence des tests de disponibilité : 60s, 300s, 600s ou 900s"
  type        = string
  default     = "60s"
  validation {
    condition     = contains(["60s", "300s", "600s", "900s"], var.uptime_period)
    error_message = "uptime_period vaut 60s, 300s, 600s ou 900s."
  }
}

variable "uptime_regions" {
  description = "Régions d'où partent les tests (USA, EUROPE, SOUTH_AMERICA, ASIA_PACIFIC, USA_OREGON, USA_IOWA, USA_VIRGINIA). Vide : toutes"
  type        = list(string)
  default     = []
  validation {
    condition     = length(var.uptime_regions) == 0 || length(var.uptime_regions) >= 3
    error_message = "Indiquer au moins 3 régions, ou aucune (toutes)."
  }
}

variable "uptime_checks" {
  description = "Tests retenus parmi api (/health), db (/dbup, prouve aussi que l'API répond) et web (/api/health)"
  type        = list(string)
  default     = ["api", "db", "web"]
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

variable "db_connections_threshold" {
  description = "Connexions à la base au-delà desquelles on alerte. db-f1-micro en accepte 25, dont 3 réservées ; à relever avec le palier."
  type        = number
  default     = 18
}

# ---------------- Agent SRE (ADR 0018, plan AIOps lot 2) ----------------
# Vides par défaut : rien n'est créé, la prod reste inchangée tant que le lot 2 n'est pas validé en dev.

variable "sre_alerts_topic" {
  type        = string
  description = "Sujet Pub/Sub sre-alerts du projet AIOps (projects/<id>/topics/sre-alerts). Vide : pas de canal vers l'agent."
  default     = ""
}

variable "sre_agent_service_account" {
  type        = string
  description = "Compte sre-agent-sa du projet AIOps, qui reçoit les droits de LECTURE sur ce projet. Vide : aucun droit."
  default     = ""
}

# Battement des balayages du worker (ADR 0024, couche 1b). À couper (false) pendant qu'un environnement est en veille :
# sans worker, l'alerte d'absence se déclencherait.
variable "enable_sweep_heartbeat_alert" {
  type    = bool
  default = true
}

variable "sweep_heartbeat_absence" {
  type        = string
  description = "Durée sans balayage d'une minute avant l'alerte"
  default     = "600s"
}

# ---------------- Antivirus des fichiers (ADR 0028) ----------------

variable "enable_file_scanner_alerts" {
  type        = bool
  description = "Alertes de l'antivirus (même valeur que file_scanner_enabled du module app)"
  default     = false
}

variable "file_scanner_service" {
  type    = string
  default = "file-scanner"
}

variable "file_scanner_signatures_job" {
  type    = string
  default = "file-scanner-signatures"
}
