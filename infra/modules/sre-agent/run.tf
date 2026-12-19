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
  # Audience des jetons OIDC de Pub/Sub : déclarée ici, sinon Cloud Run n'accepte que l'URL du service
  custom_audiences = [local.push_audience]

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
