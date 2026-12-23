# ---------------------------------------------------------------------------
# Antivirus des fichiers déposés (docs/architecture/decisions/0028-antivirus-fichiers.md)
# - service privé file-scanner : ClamAV ; le worker lui donne la clé d'un PDF ou d'une photo HEIC, il répond « sain »
#   ou « infecté » ;
# - job file-scanner-signatures (même image, APP_PROCESS=signatures) : met à jour la copie des signatures de ClamAV
#   dans un bucket, lue par le service à son démarrage.
# Mise en service en deux temps (apps/file-scanner/README.md) : appliquer avec file_scanner_enabled = false, déployer
# l'image (deploy.yml remplit aussi le bucket des signatures), puis passer la variable à true et appliquer.
# Ni l'un ni l'autre n'est relié au VPC : pas de base ni de Redis ; le job télécharge depuis database.clamav.net.
# ---------------------------------------------------------------------------

resource "google_project_service" "cloudscheduler" {
  project            = var.project_id
  service            = "cloudscheduler.googleapis.com"
  disable_on_destroy = false
}

# Identité du service : lire les fichiers et les signatures. Ni la base, ni les secrets, ni aucune écriture :
# ClamAV ouvre des fichiers hostiles, une faille n'y donnerait que de la lecture.
resource "google_service_account" "file_scanner" {
  project      = var.project_id
  account_id   = "sa-file-scanner"
  display_name = "Antivirus - analyse des fichiers"
}

# Identité du job : écrire les signatures, sans accès aux fichiers des utilisateurs.
resource "google_service_account" "file_scanner_signatures" {
  project      = var.project_id
  account_id   = "sa-file-scanner-signatures"
  display_name = "Antivirus - mise à jour des signatures"
}

# Copie des signatures : téléchargeable à nouveau à tout moment, donc sans filet de suppression réversible.
resource "google_storage_bucket" "clamav_signatures" {
  project  = var.project_id
  name     = "${var.project_id}-clamav-signatures"
  location = var.region

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = true

  soft_delete_policy {
    retention_duration_seconds = 0
  }

  labels = {
    env = var.env_name
  }

  depends_on = [google_project_service.storage]
}

resource "google_storage_bucket_iam_member" "file_scanner_reads_files" {
  bucket = google_storage_bucket.files.name
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.file_scanner.email}"
}

resource "google_storage_bucket_iam_member" "file_scanner_reads_signatures" {
  bucket = google_storage_bucket.clamav_signatures.name
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.file_scanner.email}"
}

resource "google_storage_bucket_iam_member" "signatures_job_updates_signatures" {
  bucket = google_storage_bucket.clamav_signatures.name
  role   = "roles/storage.objectUser"
  member = "serviceAccount:${google_service_account.file_scanner_signatures.email}"
}

resource "google_cloud_run_v2_service" "file_scanner" {
  project             = var.project_id
  name                = "file-scanner"
  location            = var.region
  deletion_protection = var.env_name == "prod"
  # Le worker l'appelle par son adresse publique (sa sortie VPC ne couvre que les plages privées) : l'entrée reste
  # ouverte, mais Cloud Run refuse tout appelant sans roles/run.invoker (ci-dessous). Jamais allUsers.
  ingress = "INGRESS_TRAFFIC_ALL"

  template {
    service_account = google_service_account.file_scanner.email
    # Une analyse prend 2 minutes au plus (clamd.conf) ; le worker attend 3 minutes
    timeout = "180s"
    # Deux analyses à la fois : MaxThreads de clamd.conf
    max_instance_request_concurrency = 2

    # Rien ne tourne au repos : un PDF peut attendre le démarrage (chargement des signatures)
    scaling {
      min_instance_count = 0
      max_instance_count = 1
    }

    containers {
      # Image provisoire : deploy.yml la remplace par apps/file-scanner
      image = "us-docker.pkg.dev/cloudrun/container/hello"

      ports { container_port = 8080 }

      # Signatures en mémoire, et leur copie sur /tmp (en mémoire aussi)
      resources {
        cpu_idle          = true
        startup_cpu_boost = true
        limits = {
          cpu    = "1"
          memory = "4Gi"
        }
      }

      # Le port n'ouvre qu'une fois les signatures chargées : 240 s au plus (maximum de Cloud Run)
      startup_probe {
        period_seconds    = 10
        timeout_seconds   = 5
        failure_threshold = 24
        tcp_socket {
          port = 8080
        }
      }

      env {
        name  = "FILES_BUCKET"
        value = google_storage_bucket.files.name
      }
      env {
        name  = "SIGNATURES_BUCKET"
        value = google_storage_bucket.clamav_signatures.name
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

  depends_on = [
    google_storage_bucket_iam_member.file_scanner_reads_files,
    google_storage_bucket_iam_member.file_scanner_reads_signatures,
  ]
}

# Seul sa-app-runtime (le worker) peut demander une analyse
resource "google_cloud_run_v2_service_iam_member" "runtime_invokes_file_scanner" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.file_scanner.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_cloud_run_v2_job" "file_scanner_signatures" {
  project             = var.project_id
  name                = "file-scanner-signatures"
  location            = var.region
  deletion_protection = var.env_name == "prod"

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account = google_service_account.file_scanner_signatures.email
      # Pas de nouvelle tentative : ClamAV bloque un client trop insistant, la planification repasse 6 h plus tard
      max_retries = 0
      timeout     = "900s"

      containers {
        # Image provisoire : deploy.yml la remplace par apps/file-scanner
        image = "us-docker.pkg.dev/cloudrun/container/hello"

        # freshclam charge les nouvelles signatures pour les vérifier avant de les garder
        resources {
          limits = {
            cpu    = "1"
            memory = "4Gi"
          }
        }

        env {
          name  = "APP_PROCESS"
          value = "signatures"
        }
        env {
          name  = "SIGNATURES_BUCKET"
          value = google_storage_bucket.clamav_signatures.name
        }
      }
    }
  }

  lifecycle {
    ignore_changes = [
      template[0].template[0].containers[0].image,
      client,
      client_version,
    ]
  }

  depends_on = [google_storage_bucket_iam_member.signatures_job_updates_signatures]
}

# Le job est lancé par Cloud Scheduler avec sa propre identité : ce job seulement
resource "google_cloud_run_v2_job_iam_member" "signatures_job_runs_itself" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_job.file_scanner_signatures.name
  role     = "roles/run.invoker"
  member   = "serviceAccount:${google_service_account.file_scanner_signatures.email}"
}

# Toutes les 6 heures, à une minute quelconque (ClamAV demande d'éviter les heures rondes). En pause tant que
# l'antivirus n'est pas en service : l'image provisoire ne sait pas faire ce travail.
resource "google_cloud_scheduler_job" "file_scanner_signatures" {
  project   = var.project_id
  region    = var.scheduler_region
  name      = "file-scanner-signatures"
  schedule  = "23 */6 * * *"
  time_zone = "Europe/Paris"
  paused    = !var.file_scanner_enabled

  http_target {
    http_method = "POST"
    uri         = "https://run.googleapis.com/v2/${google_cloud_run_v2_job.file_scanner_signatures.id}:run"
    oauth_token {
      service_account_email = google_service_account.file_scanner_signatures.email
    }
  }

  depends_on = [
    google_project_service.cloudscheduler,
    google_cloud_run_v2_job_iam_member.signatures_job_runs_itself,
  ]
}
