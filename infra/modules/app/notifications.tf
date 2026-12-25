# ---------------------------------------------------------------------------
# Notifications et e-mails (F12). Voir docs/architecture/decisions/0010-notifications-sendgrid-redis.md
# - Redis (Memorystore) : files BullMQ « mail » et « maintenance », sur le réseau privé (accès aux services
#   privés déjà créé pour Cloud SQL, network.tf), avec mot de passe AUTH et chiffrement TLS ;
# - e-mails (SendGrid) : DÉSACTIVÉS tant que le domaine d'expédition n'existe pas. Sans SENDGRID_API_KEY, l'API
#   et le worker démarrent et abandonnent les e-mails (journalisé) ; les notifications internes fonctionnent.
#   La clé, l'expéditeur et leur secret arrivent avec la branche « SendGrid » (ADR 0010, « En attente »).
# - service my-api-worker : même image que l'API, lancée avec APP_PROCESS=worker, CPU toujours alloué,
#   une instance au moins (traitement des files et tâche planifiée du matin), sans accès public.
# Comme les autres secrets, le mot de passe Redis figure dans l'état Terraform.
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

  # Instantanés RDB (ADR 0024) : jusqu'à une période de perte au redémarrage, au lieu de tout perdre.
  # Le schéma du fournisseur Terraform ne marque pas ce bloc ForceNew : vérifier « update in-place » dans le plan
  # avant d'appliquer (une recréation changerait l'hôte, le mot de passe AUTH et le certificat).
  persistence_config {
    persistence_mode    = var.redis_rdb_snapshot_period == "" ? "DISABLED" : "RDB"
    rdb_snapshot_period = var.redis_rdb_snapshot_period == "" ? null : var.redis_rdb_snapshot_period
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
      # Image provisoire : le CI la remplacera à chaque déploiement (même image que l'API).
      # Pas de commande dédiée : l'image provisoire ne la connaît pas (échec à la création, ressource « tainted »).
      # Le rôle est choisi par APP_PROCESS (voir apps/api/src/main.ts).
      image = "us-docker.pkg.dev/cloudrun/container/hello"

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
        name  = "APP_PROCESS"
        value = "worker"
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
      # Balayage des vidéos en attente (ADR 0026) : relance du job de conversion
      env {
        name  = "VIDEO_UPLOADS_BUCKET"
        value = google_storage_bucket.video_uploads.name
      }
      env {
        name  = "VIDEO_JOB"
        value = local.video_job_name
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
      # Boîte d'envoi des e-mails (ADR 0024) : le worker déchiffre ce que l'API a écrit
      env {
        name = "MAIL_OUTBOX_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.mail_outbox_key.secret_id
            version = "latest"
          }
        }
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
      # Temps réel (SSE, ADR 0027) : absente = éteint, les écrans gardent leurs relevés
      dynamic "env" {
        for_each = var.realtime_enabled ? ["true"] : []
        content {
          name  = "REALTIME_ENABLED"
          value = env.value
        }
      }
      # Antivirus (file-scanner.tf, ADR 0028) : absente tant qu'il n'est pas en service
      dynamic "env" {
        for_each = var.file_scanner_enabled ? [google_cloud_run_v2_service.file_scanner.uri] : []
        content {
          name  = "FILE_SCANNER_URL"
          value = env.value
        }
      }
    }
  }

  # Image déployée par le CI ; instances minimum (0 / 1) changées par l'interrupteur du bot Telegram ;
  # annotation de date posée par l'agent SRE quand il redémarre le worker (sre-cloud-run-restart)
  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      template[0].annotations,
      template[0].scaling[0].min_instance_count,
      scaling,
      client,
      client_version,
    ]
  }

  depends_on = [
    google_secret_manager_secret_iam_member.runtime_reads_db,
    google_secret_manager_secret_iam_member.runtime_reads_redis,
    google_secret_manager_secret_iam_member.runtime_reads_mail_outbox,
    google_secret_manager_secret_version.mail_outbox_key,
    google_secret_manager_secret_iam_member.runtime_reads_google_maps,
    google_secret_manager_secret_version.redis_auth,
    google_secret_manager_secret_version.google_maps_api_key,
    google_storage_bucket_iam_member.runtime_creates_files,
    google_storage_bucket_iam_member.runtime_reads_files,
  ]
}
