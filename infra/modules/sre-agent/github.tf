# Déploiement de l'image de l'agent depuis GitHub Actions (facultatif : actif si github_repo est renseigné).
# Même schéma que le module github-deploy : seul un job du dépôt, dans l'environnement GitHub du même nom
# (aiops-dev, aiops-prod), peut endosser le compte. Le workflow lui-même (.github/) est écrit par un humain.

locals {
  github_enabled = var.github_repo != "" && var.github_subject_repo != ""
}

resource "google_iam_workload_identity_pool" "github" {
  count                     = local.github_enabled ? 1 : 0
  project                   = var.project_id
  workload_identity_pool_id = "github-pool"
  display_name              = "GitHub Actions"
  depends_on                = [google_project_service.apis]
}

resource "google_iam_workload_identity_pool_provider" "github" {
  count                              = local.github_enabled ? 1 : 0
  project                            = var.project_id
  workload_identity_pool_id          = google_iam_workload_identity_pool.github[0].workload_identity_pool_id
  workload_identity_pool_provider_id = "github-provider"
  display_name                       = "GitHub OIDC"
  attribute_mapping = {
    "google.subject"       = "assertion.sub"
    "attribute.repository" = "assertion.repository"
  }
  attribute_condition = "assertion.repository == \"${var.github_repo}\""
  oidc {
    issuer_uri = "https://token.actions.githubusercontent.com"
  }
}

resource "google_service_account" "deploy" {
  count        = local.github_enabled ? 1 : 0
  project      = var.project_id
  account_id   = "sa-deploy-aiops-${var.env_name}"
  display_name = "Déploiement de l'agent SRE depuis GitHub (${var.env_name})"
}

resource "google_service_account_iam_member" "github_impersonation" {
  count              = local.github_enabled ? 1 : 0
  service_account_id = google_service_account.deploy[0].name
  role               = "roles/iam.workloadIdentityUser"
  member             = "principal://iam.googleapis.com/projects/${data.google_project.this.number}/locations/global/workloadIdentityPools/${google_iam_workload_identity_pool.github[0].workload_identity_pool_id}/subject/repo:${var.github_subject_repo}:environment:aiops-${var.env_name}"
}

# Publier l'image, mettre à jour le seul service sre-agent, en se servant du seul compte sre-agent-sa
resource "google_artifact_registry_repository_iam_member" "deploy_push" {
  count      = local.github_enabled ? 1 : 0
  project    = var.project_id
  location   = var.region
  repository = google_artifact_registry_repository.images.repository_id
  role       = "roles/artifactregistry.writer"
  member     = "serviceAccount:${google_service_account.deploy[0].email}"
}

resource "google_cloud_run_v2_service_iam_member" "deploy_developer" {
  count    = local.github_enabled ? 1 : 0
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.agent.name
  role     = "roles/run.developer"
  member   = "serviceAccount:${google_service_account.deploy[0].email}"
}

resource "google_service_account_iam_member" "deploy_act_as_agent" {
  count              = local.github_enabled ? 1 : 0
  service_account_id = google_service_account.agent.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.deploy[0].email}"
}
