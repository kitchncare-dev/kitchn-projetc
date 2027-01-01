# ---------------------------------------------------------------------------
# Lecture des plaques signalétiques (docs/architecture/decisions/0030-lecture-plaque-signaletique.md)
# Service privé plate-reader : PaddleOCR-VL sur une carte graphique L4. L'API lui envoie une photo, il rend le texte et
# les champs trouvés. Il ne garde rien.
# Mise en service en deux temps (apps/plate-reader/README.md), une fois le quota de carte graphique obtenu :
# plate_reader_created = true et appliquer, déployer l'image (deploy.yml), puis plate_reader_enabled = true et appliquer.
# Pas dans la région du reste : Paris ne propose pas cette carte sur Cloud Run.
# ---------------------------------------------------------------------------

# Identité du service : aucun droit, ni base, ni fichiers, ni secrets
resource "google_service_account" "plate_reader" {
  count        = var.plate_reader_created ? 1 : 0
  project      = var.project_id
  account_id   = "sa-plate-reader"
  display_name = "Lecture des plaques signalétiques"
}

resource "google_cloud_run_v2_service" "plate_reader" {
  count               = var.plate_reader_created ? 1 : 0
  project             = var.project_id
  name                = "plate-reader"
  location            = var.plate_reader_region
  deletion_protection = var.env_name == "prod"
  # Comme file-scanner : l'API l'appelle par son adresse publique, Cloud Run refuse tout appelant sans
  # roles/run.invoker (ci-dessous). Jamais allUsers.
  ingress = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.plate_reader[0].email
    # L'API attend 60 s au plus
    timeout = "60s"
    # Le modèle lit une photo à la fois ; les suivantes attendent leur tour dans l'instance
    max_instance_request_concurrency = 4
    gpu_zonal_redundancy_disabled    = true

    node_selector {
      accelerator = "nvidia-l4"
    }

    # Éteint sans lecture ; une seule carte au plus, c'est aussi le plafond de dépense
    scaling {
      min_instance_count = 0
      max_instance_count = 1
    }

    containers {
      # Image provisoire : deploy.yml la remplace par apps/plate-reader
      image = "us-docker.pkg.dev/cloudrun/container/hello"

      ports { container_port = 8080 }

      # Minimum de Cloud Run pour cette carte ; processeur alloué en continu, exigé avec une carte graphique
      resources {
        cpu_idle          = false
        startup_cpu_boost = true
        limits = {
          cpu              = "4"
          memory           = "16Gi"
          "nvidia.com/gpu" = "1"
        }
      }

      # Le port n'ouvre qu'une fois le modèle chargé : 240 s au plus (maximum de Cloud Run)
      startup_probe {
        period_seconds    = 5
        timeout_seconds   = 5
        failure_threshold = 48
        tcp_socket {
          port = 8080
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      scaling,
      client,
      client_version,
    ]
  }
}

# Seul sa-app-runtime (l'API) peut demander une lecture
resource "google_cloud_run_v2_service_iam_member" "runtime_invokes_plate_reader" {
  count    = var.plate_reader_created ? 1 : 0
  project  = var.project_id
  location = var.plate_reader_region
  name     = google_cloud_run_v2_service.plate_reader[0].name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.runtime.email}"
}
