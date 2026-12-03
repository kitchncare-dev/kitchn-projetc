# ---------------------------------------------------------------------------
# Notifications et e-mails (F12). Voir docs/architecture/decisions/0010-notifications-sendgrid-redis.md
# - Redis (Memorystore) : files BullMQ « mail » et « maintenance », sur le réseau privé (accès aux services
#   privés déjà créé pour Cloud SQL, network.tf), avec mot de passe AUTH et chiffrement TLS ;
# - clé SendGrid : fournie par un humain (variable sensible sendgrid_api_key), rangée dans Secret Manager ;
# - service my-api-worker : même image que l'API, lancé par « node dist/worker.js », CPU toujours alloué,
#   une instance au moins (traitement des files et tâche planifiée du matin), sans accès public.
# Comme les autres secrets, le mot de passe Redis et la clé SendGrid figurent dans l'état Terraform.
# ---------------------------------------------------------------------------

data "google_project" "this" {
  project_id = var.project_id
}

locals {
  # Adresse du front pour les liens des e-mails. Calculée (format d'URL Cloud Run déterministe) plutôt que lue
  # sur my_web_app : my_web_app dépend déjà de my_api (API_URL), la lecture inverse créerait un cycle.
  web_app_url = var.web_app_url != "" ? var.web_app_url : "https://my-web-app-${data.google_project.this.number}.${var.region}.run.app"
}

resource "google_project_service" "redis" {
  project            = var.project_id
  service            = "redis.googleapis.com"
  disable_on_destroy = false
}

resource "google_redis_instance" "queues" {
  project        = var.project_id
  name           = "queues-${var.env_name}"
  display_name   = "Files de traitement (${var.env_name})"
  region         = var.region
  tier           = var.redis_tier
  memory_size_gb = var.redis_memory_size_gb
  redis_version  = "REDIS_7_2"

  authorized_network = google_compute_network.vpc.id
  connect_mode       = "PRIVATE_SERVICE_ACCESS"

  auth_enabled            = true
  transit_encryption_mode = "SERVER_AUTHENTICATION"

  # BullMQ exige que Redis ne supprime jamais de clé pour libérer de la mémoire
  redis_configs = {
    maxmemory-policy = "noeviction"
  }

  depends_on = [
    google_project_service.redis,
    google_service_networking_connection.private_services,
  ]
}

resource "google_secret_manager_secret" "redis_auth" {
  project   = var.project_id
  secret_id = "redis-auth"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "redis_auth" {
  secret      = google_secret_manager_secret.redis_auth.id
  secret_data = google_redis_instance.queues.auth_string
}

resource "google_secret_manager_secret_iam_member" "runtime_reads_redis" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.redis_auth.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_secret_manager_secret" "sendgrid_api_key" {
  project   = var.project_id
  secret_id = "sendgrid-api-key"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "sendgrid_api_key" {
  secret      = google_secret_manager_secret.sendgrid_api_key.id
  secret_data = var.sendgrid_api_key
}

resource "google_secret_manager_secret_iam_member" "runtime_reads_sendgrid" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.sendgrid_api_key.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}

# ---------------------------------------------------------------------------
# Service Cloud Run : worker (nom Cloud Run "my-api-worker")
# ---------------------------------------------------------------------------
resource "google_cloud_run_v2_service" "my_api_worker" {
  project             = var.project_id
  name                = "my-api-worker"
  location            = var.region
  deletion_protection = var.env_name == "prod"
  # Aucune requête attendue de l'extérieur : seule la sonde de santé de Cloud Run l'appelle
  ingress = "INGRESS_TRAFFIC_INTERNAL_ONLY"

  template {
    service_account = google_service_account.runtime.email

    # Une seule instance, toujours démarrée : elle consomme les files en continu
    scaling {
      min_instance_count = 1
      max_instance_count = 1
    }

    vpc_access {
      network_interfaces {
        network    = google_compute_network.vpc.id
        subnetwork = google_compute_subnetwork.run.id
      }
      egress = "PRIVATE_RANGES_ONLY"
    }

    containers {
      # Image provisoire : le CI la remplacera à chaque déploiement (même image que l'API)
      image   = "us-docker.pkg.dev/cloudrun/container/hello"
      command = ["node", "dist/worker.js"]

      ports { container_port = 8080 }

      resources {
        # CPU alloué en permanence (pas seulement pendant une requête HTTP)
        cpu_idle = false
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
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
        name  = "REDIS_HOST"
        value = google_redis_instance.queues.host
      }
      env {
        name  = "REDIS_PORT"
        value = tostring(google_redis_instance.queues.port)
      }
      env {
        name  = "REDIS_CA_CERT"
        value = google_redis_instance.queues.server_ca_certs[0].cert
      }
      env {
        name = "REDIS_AUTH"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.redis_auth.secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "SENDGRID_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.sendgrid_api_key.secret_id
            version = "latest"
          }
        }
      }
      env {
        name  = "MAIL_FROM"
        value = var.mail_from
      }
      env {
        name  = "MAIL_FROM_NAME"
        value = var.mail_from_name
      }
      env {
        name  = "WEB_APP_URL"
        value = local.web_app_url
      }
      env {
        name = "GOOGLE_MAPS_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.google_maps_api_key.secret_id
            version = "latest"
          }
        }
      }
    }
  }

  # Important : Terraform ne doit pas écraser l'image déployée par le CI
  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      client,
      client_version,
    ]
  }

  depends_on = [
    google_secret_manager_secret_iam_member.runtime_reads_db,
    google_secret_manager_secret_iam_member.runtime_reads_redis,
    google_secret_manager_secret_iam_member.runtime_reads_sendgrid,
    google_secret_manager_secret_iam_member.runtime_reads_google_maps,
    google_secret_manager_secret_version.redis_auth,
    google_secret_manager_secret_version.sendgrid_api_key,
    google_secret_manager_secret_version.google_maps_api_key,
    google_storage_bucket_iam_member.runtime_creates_files,
    google_storage_bucket_iam_member.runtime_reads_files,
  ]
}
