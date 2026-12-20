# Service sre-agent (ADR 0018) : réveillé par Pub/Sub, 0 instance au repos. Ni VPC, ni base, ni Redis de
# l'application : il doit tenir quand le reste tombe.

resource "google_cloud_run_v2_service" "agent" {
  project             = var.project_id
  name                = local.service_name
  location            = var.region
  labels              = local.labels
  deletion_protection = var.env_name == "prod"
  # Joignable par Pub/Sub ; l'IAM (run.invoker) n'accepte que le compte de push, jamais allUsers
  ingress = "INGRESS_TRAFFIC_ALL"
  # Audiences des jetons OIDC (Pub/Sub ; pont Telegram pour les approbations) : déclarées ici, sinon Cloud Run
  # n'accepte que l'URL du service
  custom_audiences = [local.push_audience, local.approval_audience]

  template {
    service_account                  = google_service_account.agent.email
    timeout                          = "120s"
    max_instance_request_concurrency = 10
    labels                           = local.labels

    scaling {
      min_instance_count = 0
      max_instance_count = var.max_instances
    }

    containers {
      # Image provisoire : le pipeline de l'agent la remplacera à chaque déploiement
      image = "us-docker.pkg.dev/cloudrun/container/hello"

      ports { container_port = 8080 }

      resources {
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
        cpu_idle = true
      }

      env {
        name  = "SRE_ENV"
        value = var.env_name
      }
      env {
        name  = "GCP_PROJECT_ID"
        value = var.project_id
      }
      env {
        name  = "PUSH_AUDIENCE"
        value = local.push_audience
      }
      env {
        name  = "PUSH_SERVICE_ACCOUNT"
        value = google_service_account.push.email
      }
      # Deuxième niveau de l'interrupteur (ADR 0020) : niveau d'autonomie imposé par la configuration
      env {
        name  = "AUTONOMY_LEVEL"
        value = var.autonomy_level
      }
      env {
        name  = "MONITORED_PROJECTS"
        value = join(",", [for p in var.monitored_projects : p.project_id])
      }

      # Lot 3 : diagnostic par le modèle (ADR 0019). Modèle vide = diagnostic désactivé.
      dynamic "env" {
        for_each = {
          LLM_MODEL             = var.llm_model
          LLM_LOCATION          = var.llm_location
          LLM_MAX_OUTPUT_TOKENS = tostring(var.llm_max_output_tokens)
          LLM_DAILY_MAX_CALLS   = tostring(var.llm_daily_max_calls)
          LLM_DAILY_MAX_TOKENS  = tostring(var.llm_daily_max_tokens)
          DIAGNOSIS_BUDGET_MS   = tostring(var.diagnosis_budget_ms)
          APP_REGION            = var.app_region
          CLOUD_RUN_SERVICES    = join(",", var.cloud_run_services)
          CLOUD_SQL_INSTANCES   = join(",", var.cloud_sql_instances)
          # Lot 5 : Telegram (diagnostics, approbations) et workflows. Vides : ni envoi, ni approbation.
          BRIDGE_URL               = var.bridge_url
          APPROVER_SERVICE_ACCOUNT = var.bridge_service_account
          APPROVAL_AUDIENCE        = var.bridge_service_account == "" ? "" : local.approval_audience
          WORKFLOWS_REGION         = var.region
        }
        content {
          name  = env.key
          value = env.value
        }
      }

      startup_probe {
        http_get { path = "/health" }
        period_seconds    = 3
        failure_threshold = 10
      }
    }
  }

  lifecycle {
    # Image publiée par le pipeline de l'agent ; « scaling », client et client_version réécrits par gcloud
    ignore_changes = [
      template[0].containers[0].image,
      scaling,
      client,
      client_version,
    ]
  }

  depends_on = [google_project_service.apis, google_firestore_database.registry]
}

# Seul le compte de push de Pub/Sub peut appeler le service
resource "google_cloud_run_v2_service_iam_member" "push_invoker" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.agent.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.push.email}"
}
