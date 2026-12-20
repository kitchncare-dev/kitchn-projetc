# Identités de l'agent (ADR 0020). Lots 1 et 2 : lecture seule.

# Service sre-agent : réception, registre, diagnostic. Jamais de droit de modification de l'infrastructure.
resource "google_service_account" "agent" {
  project      = var.project_id
  account_id   = "sre-agent-sa"
  display_name = "Agent SRE : réception et diagnostic (${var.env_name})"
  depends_on   = [google_project_service.apis]
}

# Droits dans le projet AIOps seulement
resource "google_project_iam_member" "agent" {
  for_each = toset([
    "roles/datastore.user",     # registre Firestore
    "roles/aiplatform.user",    # modèle sur Vertex AI (lot 3, ADR 0019)
    "roles/logging.logWriter",  # journaux structurés
    "roles/monitoring.metricWriter",
  ])
  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${google_service_account.agent.email}"
}

# Compte qui signe les jetons OIDC des messages poussés par Pub/Sub vers sre-agent
resource "google_service_account" "push" {
  project      = var.project_id
  account_id   = "sre-pubsub-push-sa"
  display_name = "Pub/Sub vers sre-agent (${var.env_name})"
  depends_on   = [google_project_service.apis]
}

# Lot 5 (ADR 0020 à 0022) : comptes d'exécution. Désactivés tant que l'exécution n'est pas raccordée à un projet
# (remediation_project_id vide). Droits : execution.tf (projet AIOps) et module sre-remediation (projet surveillé).
resource "google_service_account" "orchestrator" {
  project      = var.project_id
  account_id   = "sre-orchestrator-sa"
  display_name = "Agent SRE : exécution des workflows (${var.env_name})"
  disabled     = !local.execution_enabled
  depends_on   = [google_project_service.apis]
}

resource "google_service_account" "remediation" {
  project      = var.project_id
  account_id   = "sre-remediation-sa"
  display_name = "Agent SRE : actions correctives (${var.env_name})"
  disabled     = !local.execution_enabled
  depends_on   = [google_project_service.apis]
}
