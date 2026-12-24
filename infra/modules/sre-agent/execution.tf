# ---------------------------------------------------------------------------
# Lot 5 (ADR 0020 à 0022) : exécution des runbooks par Cloud Workflows, après approbation du propriétaire (L2).
#
#   sre-agent-sa          lance une exécution de workflow (workflows.invoker), rien d'autre ;
#   sre-orchestrator-sa   identité des workflows : lit l'interrupteur (Firestore, lecture seule), obtient un jeton
#                         court de sre-remediation-sa ;
#   sre-remediation-sa    modifie les seuls services de la liste, dans le projet surveillé (module sre-remediation).
#
# Les workflows revérifient cible, paramètres, interrupteur et mode maintenance : ils ne font pas confiance à
# l'agent. Le catalogue est fermé : un workflow par runbook « change » certifié, aucun paramètre libre.
# ---------------------------------------------------------------------------

locals {
  execution_enabled = var.remediation_project_id != ""
  # Audience des jetons du pont Telegram vers l'agent (routes /approvals, /control)
  approval_audience = "sre-agent-approvals-${var.env_name}"

  # Un workflow par runbook, chacun avec ses seules cibles. Cibles vides : le workflow refuse tout.
  runbook_workflows = {
    # Le worker peut aussi être ramené en arrière (dev, décision du 2026-12-23)
    sre-cloud-run-rollback = { file = "cloud-run-rollback.yaml", targets = concat(var.remediation_targets, var.worker_targets) }
    sre-cloud-run-scale    = { file = "cloud-run-scale.yaml", targets = var.remediation_targets }
    sre-cloud-run-restore  = { file = "cloud-run-restore.yaml", targets = var.remediation_targets }
    sre-cloud-run-restart  = { file = "cloud-run-restart.yaml", targets = var.worker_targets }
    sre-cloud-run-job      = { file = "cloud-run-job.yaml", targets = var.job_targets }
    sre-cloud-sql-scale    = { file = "cloud-sql-scale.yaml", targets = var.sql_targets }
  }
}

resource "google_project_service" "execution" {
  for_each           = local.execution_enabled ? toset(["workflows.googleapis.com", "workflowexecutions.googleapis.com"]) : toset([])
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

resource "google_workflows_workflow" "runbooks" {
  for_each        = { for name, workflow in local.runbook_workflows : name => workflow if local.execution_enabled }
  project         = var.project_id
  name            = each.key
  region          = var.region
  description     = "Runbook de l'agent SRE (ADR 0021), lancé après approbation du propriétaire"
  service_account = google_service_account.orchestrator.id
  labels          = local.labels
  source_contents = file("${path.module}/workflows/${each.value.file}")
  user_env_vars = {
    TARGETS        = join(",", each.value.targets)
    APP_PROJECT    = var.remediation_project_id
    APP_REGION     = var.app_region
    REMEDIATION_SA = google_service_account.remediation.email
    # Bornes de policies/thresholds.yaml (scale_cloud_run, restore_cloud_run_config.max_min_instances)
    MAX_MIN_INSTANCES = "3"
    MAX_MAX_INSTANCES = "10"
    # Paliers de policies/thresholds.yaml (cloud_sql_scale), du plus petit au plus grand
    TIERS        = "db-f1-micro,db-g1-small,db-custom-1-3840,db-custom-2-7680"
    MAX_STEPS_UP = "2"
  }
  deletion_protection = false
  depends_on          = [google_project_service.execution]
}

# L'agent lance les workflows et lit leurs exécutions (rôle au niveau du projet : il n'y a que ces workflows)
resource "google_project_iam_member" "agent_invokes_workflows" {
  for_each = local.execution_enabled ? toset(["roles/workflows.invoker", "roles/workflows.viewer"]) : toset([])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.agent.email}"
}

# Orchestrateur : lire l'interrupteur et le mode maintenance, écrire ses journaux
resource "google_project_iam_member" "orchestrator" {
  for_each = local.execution_enabled ? toset(["roles/datastore.viewer", "roles/logging.logWriter"]) : toset([])
  project  = var.project_id
  role     = each.value
  member   = "serviceAccount:${google_service_account.orchestrator.email}"
}

# Orchestrateur : jeton court de sre-remediation-sa (et de lui seul)
resource "google_service_account_iam_member" "orchestrator_impersonates_remediation" {
  count              = local.execution_enabled ? 1 : 0
  service_account_id = google_service_account.remediation.name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${google_service_account.orchestrator.email}"
}

# Pont Telegram : appeler l'agent (approbations, commandes). L'agent vérifie aussi le compte et l'audience.
resource "google_cloud_run_v2_service_iam_member" "bridge_invoker" {
  count    = var.bridge_service_account == "" ? 0 : 1
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.agent.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${var.bridge_service_account}"
}
