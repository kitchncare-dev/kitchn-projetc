# ---------------------------------------------------------------------------
# Vidéos d'intervention (docs/architecture/decisions/0026-videos-intervention.md)
# - le navigateur dépose la vidéo d'origine directement dans un bucket de dépôt, par une session reprenable ouverte
#   par l'API (Cloud Run limite une requête à 32 Mio : une vidéo ne passe ni par le front ni par l'API) ;
# - le job my-api-video (même image que l'API, APP_PROCESS=video) la convertit (ffmpeg) et dépose le MP4 et son
#   image d'aperçu dans le bucket des fichiers, sous le préfixe ephemeral/ (rétention de l'ADR 0025) ;
# - l'API lance le job à chaque vidéo reçue ; le worker relance toutes les 5 minutes s'il reste des vidéos en attente.
# ---------------------------------------------------------------------------

locals {
  # Nom complet du job, connu avant sa création (l'API et le job lui-même le lisent dans VIDEO_JOB)
  video_job_name = "projects/${var.project_id}/locations/${var.region}/jobs/my-api-video"
}

# Bucket de dépôt : sources brutes, effacées au bout de 2 jours (converties en quelques minutes). Sans filet de
# suppression réversible : une source n'a plus d'utilité une fois convertie.
resource "google_storage_bucket" "video_uploads" {
  project  = var.project_id
  name     = "${var.project_id}-video-uploads"
  location = var.region

  uniform_bucket_level_access = true
  public_access_prevention    = "enforced"
  force_destroy               = true # sources jetables

  soft_delete_policy {
    retention_duration_seconds = 0
  }

  lifecycle_rule {
    condition {
      age = 2
    }
    action {
      type = "Delete"
    }
  }

  # Envoi depuis le site seulement (la session reprenable porte aussi l'origine, fixée par l'API)
  cors {
    origin          = [local.web_app_url]
    method          = ["PUT", "OPTIONS"]
    response_header = ["Content-Type", "Content-Range", "Range", "X-Goog-Upload-Status"]
    max_age_seconds = 3600
  }

  labels = {
    env = var.env_name
  }

  depends_on = [google_project_service.storage]
}

# L'API ouvre les sessions de dépôt (création) et vérifie la taille reçue ; le job lit la source.
resource "google_storage_bucket_iam_member" "runtime_creates_video_uploads" {
  bucket = google_storage_bucket.video_uploads.name
  role   = "roles/storage.objectCreator"
  member = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_storage_bucket_iam_member" "runtime_reads_video_uploads" {
  bucket = google_storage_bucket.video_uploads.name
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.runtime.email}"
}

# Job de conversion : une exécution prend elle-même les vidéos en attente en base (sans argument), plusieurs
# exécutions simultanées ne se gênent pas. Pas de nouvelle tentative de Cloud Run : les reprises sont gérées en base
# (3 tentatives par vidéo) et le worker relance le job.
resource "google_cloud_run_v2_job" "video" {
  project             = var.project_id
  name                = "my-api-video"
  location            = var.region
  deletion_protection = var.env_name == "prod"

  template {
    task_count  = 1
    parallelism = 1

    template {
      service_account = google_service_account.runtime.email
      max_retries     = 0
      timeout         = "900s"

      vpc_access {
        network_interfaces {
          network    = google_compute_network.vpc.id
          subnetwork = google_compute_subnetwork.run.id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        # Image provisoire : le CI la remplace par l'image de l'API à chaque déploiement (deploy.yml)
        image = "us-docker.pkg.dev/cloudrun/container/hello"

        # Conversion 1080p en H.264 (préréglage slow) : 4 vCPU. /tmp est en mémoire : source (500 Mo au plus),
        # vidéo convertie et marge d'ffmpeg tiennent dans 8 Gio.
        resources {
          limits = {
            cpu    = "4"
            memory = "8Gi"
          }
        }

        env {
          name  = "APP_PROCESS"
          value = "video"
        }
        env {
          name  = "ENV"
          value = var.env_name
        }
        env {
          name  = "DB_HOST"
          value = google_sql_database_instance.db.private_ip_address
        }
        env {
          name  = "FILES_BUCKET"
          value = google_storage_bucket.files.name
        }
        env {
          name  = "VIDEO_UPLOADS_BUCKET"
          value = google_storage_bucket.video_uploads.name
        }
        env {
          name  = "VIDEO_JOB"
          value = local.video_job_name
        }
        env {
          name  = "WEB_APP_URL"
          value = local.web_app_url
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
}

# L'API (vidéo reçue) et le worker (balayage) lancent le job : ce job seulement, sans pouvoir le modifier.
resource "google_cloud_run_v2_job_iam_member" "runtime_runs_video_job" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_job.video.name
  role     = "roles/run.jobsExecutor"
  member   = "serviceAccount:${google_service_account.runtime.email}"
}
