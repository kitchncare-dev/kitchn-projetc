# ---------------------------------------------------------------------------
# Lecture des plaques signalétiques (docs/architecture/decisions/0030-lecture-plaque-signaletique.md)
# Service privé plate-reader : PaddleOCR-VL. L'API lui envoie une photo, il rend le texte et les champs trouvés. Il ne
# garde rien. Sans carte graphique par défaut (le compte d'essai de Google Cloud n'y donne pas droit) ;
# plate_reader_gpu = true ajoute une carte L4, une fois son quota obtenu.
# Mise en service en deux temps (apps/plate-reader/README.md) :
# plate_reader_created = true et appliquer, déployer l'image (deploy.yml), puis plate_reader_enabled = true et appliquer.
# Pas dans la région du reste : Paris ne propose pas cette carte sur Cloud Run, et le service ne change pas de région.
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
    # L'API attend 120 s au plus
    timeout = "120s"
    # Le modèle lit une photo à la fois. Sans carte, une lecture dure trop pour en faire attendre une autre derrière
    max_instance_request_concurrency = var.plate_reader_gpu ? 4 : 1
    gpu_zonal_redundancy_disabled    = var.plate_reader_gpu ? true : null

    dynamic "node_selector" {
      for_each = var.plate_reader_gpu ? [1] : []
      content {
        accelerator = "nvidia-l4"
      }
    }

    # Éteint sans lecture ; le maximum est aussi le plafond de dépense. Sans carte : 2 x 8 processeurs, le quota de
    # Cloud Run étant de 20 par région sur ce compte
    scaling {
      min_instance_count = 0
      max_instance_count = var.plate_reader_gpu ? 1 : 2
    }

    containers {
      # Image provisoire : deploy.yml la remplace par apps/plate-reader
      image = "us-docker.pkg.dev/cloudrun/container/hello"

      ports { container_port = 8080 }

      # Sans carte : payé pendant les lectures seulement ; le modèle occupe 1,3 Gio (ADR 0030). Avec la carte : minimum
      # de Cloud Run, et processeur alloué en continu
      resources {
        cpu_idle          = !var.plate_reader_gpu
        startup_cpu_boost = true
        limits = merge(
          {
            cpu    = var.plate_reader_gpu ? "4" : "8"
            memory = var.plate_reader_gpu ? "16Gi" : "4Gi"
          },
          var.plate_reader_gpu ? { "nvidia.com/gpu" = "1" } : {},
        )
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
