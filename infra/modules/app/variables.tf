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

# Clé d'API SendGrid (droit « Mail Send » seulement). Jamais dans le dépôt : à fournir au moment du plan,
# par exemple avec la variable d'environnement TF_VAR_sendgrid_api_key.
variable "sendgrid_api_key" {
  type      = string
  sensitive = true
}

# Adresse d'expédition, vérifiée dans SendGrid (expéditeur ou domaine authentifié).
variable "mail_from" {
  type = string
}

variable "mail_from_name" {
  type    = string
  default = "Kitchn"
}

# Adresse publique du front pour les liens des e-mails ; vide = URL Cloud Run de my-web-app.
variable "web_app_url" {
  type    = string
  default = ""
}

variable "redis_tier" {
  type    = string
  default = "BASIC"
}

variable "redis_memory_size_gb" {
  type    = number
  default = 1
}
