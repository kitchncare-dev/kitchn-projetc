# ---------------------------------------------------------------------------
# Droits des actions correctives de l'agent SRE dans un projet surveillé (lot 5, ADR 0020, garde-fou 1).
# Posés dans le projet de l'application, sur le compte sre-remediation-sa du projet AIOps, qui n'est utilisé que
# par les workflows du catalogue (jeton court obtenu par sre-orchestrator-sa).
#
# - rôle personnalisé minimal (lire et modifier un service, lire ses révisions), accordé SERVICE PAR SERVICE :
#   aucun droit sur les autres services, la base, Redis, les secrets ou l'IAM ;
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
