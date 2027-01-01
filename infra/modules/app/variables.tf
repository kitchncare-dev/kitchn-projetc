variable "project_id"    { type = string }
variable "region"        { type = string }
variable "env_name"      { type = string }
variable "db_tier"       { type = string }
variable "min_instances" { type = number }
variable "max_instances" { type = number }

# Plage du sous-réseau des services Cloud Run (projets séparés : la même plage peut servir en dev et en prod).
variable "run_subnet_cidr" {
  type    = string
  default = "10.10.0.0/24"
}

# IP publique de la base. Étape 1 : true (transition sans coupure). Étape 2 : false.
variable "db_public_ip" {
  type    = bool
  default = true
}

# ---------------- Notifications et e-mails (F12, ADR 0010) ----------------

# Adresse publique du front pour les liens des e-mails ; vide = URL Cloud Run de my-web-app.
variable "web_app_url" {
  type    = string
  default = ""
}

# BASIC : une zone, sans réplique. Prod passe en STANDARD_HA un peu avant le lancement (ADR 0024).
variable "redis_tier" {
  type    = string
  default = "BASIC"
}

# Instantanés RDB (ADR 0024, couche 2) : au redémarrage, Redis repart du dernier instantané au lieu de repartir vide.
# Valeurs : ONE_HOUR, SIX_HOURS, TWELVE_HOURS, TWENTY_FOUR_HOURS ; vide = persistance désactivée.
variable "redis_rdb_snapshot_period" {
  type    = string
  default = "ONE_HOUR"
  validation {
    condition     = contains(["", "ONE_HOUR", "SIX_HOURS", "TWELVE_HOURS", "TWENTY_FOUR_HOURS"], var.redis_rdb_snapshot_period)
    error_message = "Période d'instantané inconnue."
  }
}

variable "redis_memory_size_gb" {
  type    = number
  default = 1
}


# ---------------- Antivirus des fichiers (ADR 0028) ----------------

# true : l'API et le worker reçoivent FILE_SCANNER_URL ; les PDF et photos HEIC non analysés sont alors cachés aux
# autres organisations, et la mise à jour des signatures est planifiée. À passer à true seulement après un déploiement
# réussi de file-scanner (apps/file-scanner/README.md).
variable "file_scanner_enabled" {
  type    = bool
  default = false
}

# ---------------- Lecture des plaques (ADR 0030) ----------------

# true : crée le service plate-reader, éteint tant que personne ne scanne.
variable "plate_reader_created" {
  type    = bool
  default = false
}

# true : l'API reçoit PLATE_READER_URL et propose la lecture. Seulement après un déploiement réussi de l'image.
variable "plate_reader_enabled" {
  type    = bool
  default = false
}

# true : ajoute une carte graphique L4. Demande le quota correspondant, sinon l'application échoue ; redéployer ensuite
# l'image (deploy.yml choisit le moteur d'après le service).
variable "plate_reader_gpu" {
  type    = bool
  default = false
}

variable "plate_reader_region" {
  type    = string
  default = "europe-west1"
}

# ---------------- Temps réel (SSE, ADR 0027) ----------------

# true : l'API ouvre les flux et, avec le worker, annonce les changements par Redis. Une instance de my-api et une de
# my-web-app restent alors allumées tant qu'un onglet est visible (docs/architecture/temps-reel-mise-en-service.md).
variable "realtime_enabled" {
  type    = bool
  default = false
}

# Cloud Scheduler peut appeler un job d'une autre région : celle de l'agent SRE, où il est déjà utilisé.
variable "scheduler_region" {
  type    = string
  default = "europe-west1"
}
