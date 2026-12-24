# ---------------------------------------------------------------------------
# Droits des actions correctives de l'agent SRE dans un projet surveillé (lot 5, ADR 0020, garde-fou 1).
# Posés dans le projet de l'application, sur le compte sre-remediation-sa du projet AIOps, qui n'est utilisé que
# par les workflows du catalogue (jeton court obtenu par sre-orchestrator-sa).
#
# - rôle personnalisé minimal (lire et modifier un service, lire ses révisions), accordé SERVICE PAR SERVICE :
#   aucun droit sur les autres services, Redis, les secrets ou l'IAM ;
# - jobs relançables : lire et lancer CE job, sans pouvoir le modifier ni changer ses paramètres ;
# - bases dont le palier peut monter : lire et modifier CETTE instance (condition IAM). Cloud SQL n'a pas de droit
#   limité au palier : c'est le workflow sre-cloud-sql-scale qui n'envoie que ce champ. Ni connexion à la base, ni
#   suppression, ni utilisateurs, ni sauvegardes ;
# - agir au nom des comptes d'exécution des services (exigé par Cloud Run pour modifier leur modèle de révision) ;
# - lire le réseau (exigé par Cloud Run pour un service relié au VPC, comme my-api) ;
# - lire les images (exigé par Cloud Run pour créer une révision, par exemple en changeant le nombre d'instances).
# Liste vide (ou compte vide) : aucun droit.
# ---------------------------------------------------------------------------

terraform {
  required_providers {
    google = { source = "hashicorp/google" }
  }
}

variable "project_id" { type = string }
variable "region" { type = string }

variable "remediation_service_account" {
  type        = string
  description = "Compte sre-remediation-sa du projet AIOps (sortie remediation_service_account). Vide : aucun droit."
}

variable "services" {
  type        = list(string)
  description = "Services Cloud Run modifiables (même liste que policies/permissions.yaml pour rollback / scale)"
  default     = ["my-api", "my-web-app"]
}

variable "jobs" {
  type        = list(string)
  description = "Jobs Cloud Run relançables (même liste que policies/permissions.yaml pour run_cloud_run_job)"
  default     = []
}

variable "cloud_sql_instances" {
  type        = list(string)
  description = "Instances Cloud SQL dont le palier peut monter (même liste que policies/permissions.yaml pour cloud_sql_scale)"
  default     = []
}

variable "artifact_repo_id" {
  type        = string
  description = "Dépôt d'images de l'application : changer le nombre d'instances crée une révision, qui exige de lire son image"
}

variable "runtime_service_accounts" {
  type        = list(string)
  description = "Comptes d'exécution de ces services"
}

locals {
  enabled = var.remediation_service_account != ""
  member  = "serviceAccount:${var.remediation_service_account}"
}

resource "google_project_iam_custom_role" "remediation" {
  count       = local.enabled ? 1 : 0
  project     = var.project_id
  role_id     = "sreRemediationCloudRun"
  title       = "Agent SRE : retour arrière et instances Cloud Run"
  description = "Lire et modifier un service Cloud Run (trafic, instances), lire ses révisions. Accordé service par service."
  permissions = [
    "run.services.get",
    "run.services.update",
    "run.revisions.get",
    "run.revisions.list",
  ]
}

resource "google_cloud_run_v2_service_iam_member" "remediation" {
  for_each = local.enabled ? toset(var.services) : toset([])
  project  = var.project_id
  location = var.region
  name     = each.value
  role     = google_project_iam_custom_role.remediation[0].id
  member   = local.member
}

resource "google_service_account_iam_member" "remediation_acts_as" {
  for_each           = local.enabled ? toset(var.runtime_service_accounts) : toset([])
  service_account_id = "projects/${var.project_id}/serviceAccounts/${each.value}"
  role               = "roles/iam.serviceAccountUser"
  member             = local.member
}

resource "google_project_iam_member" "remediation_network_viewer" {
  count   = local.enabled ? 1 : 0
  project = var.project_id
  role    = "roles/compute.networkViewer"
  member  = local.member
}

resource "google_artifact_registry_repository_iam_member" "remediation_reads_images" {
  count      = local.enabled ? 1 : 0
  project    = var.project_id
  location   = var.region
  repository = var.artifact_repo_id
  role       = "roles/artifactregistry.reader"
  member     = local.member
}

# ---------------- Jobs relançables ----------------

resource "google_project_iam_custom_role" "run_jobs" {
  count       = local.enabled && length(var.jobs) > 0 ? 1 : 0
  project     = var.project_id
  role_id     = "sreRemediationRunJob"
  title       = "Agent SRE : relance d'un job"
  description = "Lire et lancer un job Cloud Run, sans le modifier. Accordé job par job."
  permissions = [
    "run.jobs.get",
    "run.jobs.run",
  ]
}

resource "google_cloud_run_v2_job_iam_member" "remediation_runs_jobs" {
  for_each = local.enabled ? toset(var.jobs) : toset([])
  project  = var.project_id
  location = var.region
  name     = each.value
  role     = google_project_iam_custom_role.run_jobs[0].id
  member   = local.member
}

# ---------------- Palier de la base ----------------

resource "google_project_iam_custom_role" "sql_scale" {
  count       = local.enabled && length(var.cloud_sql_instances) > 0 ? 1 : 0
  project     = var.project_id
  role_id     = "sreRemediationCloudSqlScale"
  title       = "Agent SRE : palier de la base"
  description = "Lire et modifier les réglages d'une instance Cloud SQL. Accordé instance par instance (condition)."
  permissions = [
    "cloudsql.instances.get",
    "cloudsql.instances.update",
  ]
}

# Cloud SQL n'a pas d'IAM par instance : droit posé sur le projet, limité à l'instance par une condition
resource "google_project_iam_member" "remediation_scales_sql" {
  for_each = local.enabled ? toset(var.cloud_sql_instances) : toset([])
  project  = var.project_id
  role     = google_project_iam_custom_role.sql_scale[0].id
  member   = local.member
  condition {
    title       = "instance_${each.value}"
    description = "Cette instance seulement"
    expression  = "resource.service == \"sqladmin.googleapis.com\" && resource.type == \"sqladmin.googleapis.com/Instance\" && resource.name == \"projects/${var.project_id}/instances/${each.value}\""
  }
}
