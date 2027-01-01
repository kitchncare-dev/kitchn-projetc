# ---------------------------------------------------------------------------
# Lecture des plaques signalétiques (docs/architecture/decisions/0030-lecture-plaque-signaletique.md)
# Service privé plate-reader : PP-OCRv6, sans carte graphique. L'API lui envoie une photo, il rend le texte et les
# champs trouvés. Il ne garde rien.
# Mise en service en deux temps (apps/plate-reader/README.md) :
# plate_reader_created = true et appliquer, déployer l'image (deploy.yml), puis plate_reader_enabled = true et appliquer.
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
    # Une photo à la fois : elle a tous les processeurs pour elle
    max_instance_request_concurrency = 1

    # Éteint sans lecture ; le maximum est aussi le plafond de dépense : 2 x 8 processeurs, le quota de Cloud Run étant
    # de 20 par région sur ce compte
    scaling {
      min_instance_count = 0
      max_instance_count = 2
    }

    containers {
      # Image provisoire : deploy.yml la remplace par apps/plate-reader
      image = "us-docker.pkg.dev/cloudrun/container/hello"

      ports { container_port = 8080 }

      # 8 processeurs pour lire au plus vite (4 Gio est alors le minimum de Cloud Run), payés pendant les lectures
      resources {
        cpu_idle          = true
        startup_cpu_boost = true
        limits            = { cpu = "8", memory = "4Gi" }
      }

      # true : le texte lu va au journal, pour comprendre une plaque mal lue. Jamais la photo
      env {
        name  = "LOG_PLATE_TEXT"
        value = tostring(var.plate_reader_log_text)
      }

      # Le port n'ouvre qu'une fois les modèles chargés, en quelques secondes : vérifié chaque seconde, pour ne pas
      # faire attendre la première lecture
      startup_probe {
        period_seconds    = 1
        timeout_seconds   = 1
        failure_threshold = 120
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
