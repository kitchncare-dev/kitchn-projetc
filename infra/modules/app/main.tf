# Dépôt d'images Docker (les images "api" et "web" y sont publiées par le CI)
resource "google_artifact_registry_repository" "images" {
  project       = var.project_id
  location      = var.region
  repository_id = "app"
  format        = "DOCKER"
}

# Identité de l'API (a le droit de joindre Cloud SQL et de lire le mot de passe de la base)
resource "google_service_account" "runtime" {
  project      = var.project_id
  account_id   = "sa-app-runtime"
  display_name = "Runtime Cloud Run"
}

# Identité du front web (aucun droit : il n'accède ni à la base ni aux secrets)
resource "google_service_account" "web_runtime" {
  project      = var.project_id
  account_id   = "sa-web-runtime"
  display_name = "Runtime Cloud Run - web"
}

resource "google_project_iam_member" "runtime_sql" {
  project = var.project_id
  role    = "roles/cloudsql.client"
  member  = "serviceAccount:${google_service_account.runtime.email}"
}

# Connexion à la base avec l'identité IAM du compte de service (sans mot de passe), voir ADR 0006
resource "google_project_iam_member" "runtime_sql_instance_user" {
  project = var.project_id
  role    = "roles/cloudsql.instanceUser"
  member  = "serviceAccount:${google_service_account.runtime.email}"
}


resource "google_sql_database_instance" "db" {
  project             = var.project_id
  name                = "monapp-${var.env_name}-db"
  region              = var.region
  database_version    = "POSTGRES_16"
  deletion_protection = var.env_name == "prod"
  # Sauvegarde finale à la suppression de l'instance (final_backup_config) : retirée, car ce bloc n'existe qu'à
  # partir du fournisseur google 7.2.0 et le dépôt est verrouillé en 6.x (.terraform.lock.hcl). À remettre lors du
  # passage au fournisseur 7.x (prod : enabled = true, retention_days = 30). En attendant, deletion_protection
  # protège la prod contre une suppression.

  settings {
    edition = "ENTERPRISE"
    tier    = var.db_tier
    # Sauvegarde quotidienne (7 gardées). En prod : restauration à la minute près sur 7 jours
    # (journaux de transactions) et 14 sauvegardes gardées. Haute disponibilité (REGIONAL) prévue au
    # lancement public, avec une machine à cœur dédié (db-f1-micro ne la permet pas).
    backup_configuration {
      enabled                        = true
      point_in_time_recovery_enabled = var.env_name == "prod"
      transaction_log_retention_days = var.env_name == "prod" ? 7 : null
      backup_retention_settings {
        retained_backups = var.env_name == "prod" ? 14 : 7
        retention_unit   = "COUNT"
      }
    }

    # Réseau : IP privée dans app-vpc ; IP publique coupée à l'étape 2 (db_public_ip = false).
    # Chiffrement TLS obligatoire pour toute connexion.
    ip_configuration {
      ipv4_enabled                                  = var.db_public_ip
      private_network                               = google_compute_network.vpc.id
      enable_private_path_for_google_cloud_services = true
      ssl_mode                                      = "ENCRYPTED_ONLY"
    }

    # Autorise la connexion des comptes de service IAM (utilisateur de l'API, sans mot de passe)
    database_flags {
      name  = "cloudsql.iam_authentication"
      value = "on"
    }
  }

  # Arrêt / démarrage par l'interrupteur du bot Telegram (/shutdown, /start_all) : Terraform ne le défait pas
  lifecycle {
    ignore_changes = [settings[0].activation_policy]
  }

  depends_on = [google_service_networking_connection.private_services]
}

resource "google_sql_database" "app" {
  project  = var.project_id
  name     = "app"
  instance = google_sql_database_instance.db.name
}

resource "random_password" "db" {
  length  = 32
  special = false
}

# Utilisateur "app" : propriétaire du schéma. Réservé aux migrations (Job my-api-migrate), voir ADR 0006.
resource "google_sql_user" "app" {
  project  = var.project_id
  name     = "app"
  instance = google_sql_database_instance.db.name
  password = random_password.db.result
}

# Utilisateur de l'API NestJS : le compte sa-app-runtime, authentifié par IAM.
# Il n'a AUCUN droit à sa création : les droits sont donnés par les migrations (rôle app_runtime).
resource "google_sql_user" "runtime_iam" {
  project  = var.project_id
  name     = trimsuffix(google_service_account.runtime.email, ".gserviceaccount.com")
  instance = google_sql_database_instance.db.name
  type     = "CLOUD_IAM_SERVICE_ACCOUNT"
}

# Secret : mot de passe de la base
resource "google_secret_manager_secret" "db_password" {
  project   = var.project_id
  secret_id = "db-password"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "db_password" {
  secret      = google_secret_manager_secret.db_password.id
  secret_data = random_password.db.result
}

resource "google_secret_manager_secret_iam_member" "runtime_reads_db" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.db_password.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}

# ---------------------------------------------------------------------------
# Secrets de l'API (lus uniquement par sa-app-runtime), générés par Terraform comme db-password.
# - jwt-secret : signature des access tokens (variable JWT_SECRET, ADR 0004, F02) ;
# - mfa-encryption-key : chiffrement des secrets TOTP des administrateurs (variable MFA_ENCRYPTION_KEY, F06).
# L'API refuse de démarrer sur Cloud Run sans ces deux variables.
# Attention : changer mfa-encryption-key rend illisibles les seconds facteurs déjà enregistrés
# (les administrateurs devront utiliser leur phrase de secours) ; changer jwt-secret déconnecte
# seulement les access tokens en cours (10 minutes), pas les sessions.
# ---------------------------------------------------------------------------
resource "random_password" "jwt_secret" {
  length  = 64
  special = false
}

resource "google_secret_manager_secret" "jwt_secret" {
  project   = var.project_id
  secret_id = "jwt-secret"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "jwt_secret" {
  secret      = google_secret_manager_secret.jwt_secret.id
  secret_data = random_password.jwt_secret.result
}

resource "google_secret_manager_secret_iam_member" "runtime_reads_jwt" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.jwt_secret.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}

resource "random_password" "mfa_encryption_key" {
  length  = 64
  special = false
}

resource "google_secret_manager_secret" "mfa_encryption_key" {
  project   = var.project_id
  secret_id = "mfa-encryption-key"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "mfa_encryption_key" {
  secret      = google_secret_manager_secret.mfa_encryption_key.id
  secret_data = random_password.mfa_encryption_key.result
}

resource "google_secret_manager_secret_iam_member" "runtime_reads_mfa" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.mfa_encryption_key.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}

# mail-outbox-key : chiffrement du contenu des e-mails en attente dans la boîte d'envoi (variable MAIL_OUTBOX_KEY,
# ADR 0024), lue par l'API (qui écrit) et le worker (qui envoie). L'API et le worker refusent de démarrer sur
# Cloud Run sans elle : appliquer Terraform AVANT de déployer le code de la boîte d'envoi.
# Changer cette clé fait échouer les e-mails encore en attente (illisibles), sans autre effet.
resource "random_password" "mail_outbox_key" {
  length  = 64
  special = false
}

resource "google_secret_manager_secret" "mail_outbox_key" {
  project   = var.project_id
  secret_id = "mail-outbox-key"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "mail_outbox_key" {
  secret      = google_secret_manager_secret.mail_outbox_key.id
  secret_data = random_password.mail_outbox_key.result
}

resource "google_secret_manager_secret_iam_member" "runtime_reads_mail_outbox" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.mail_outbox_key.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}

# ---------------------------------------------------------------------------
# Service Cloud Run : API (nom Cloud Run "my-api")
# Attention : un nom de service Cloud Run n'accepte pas "_", seulement
# minuscules, chiffres et tirets. Le nom Terraform (my_api) peut en contenir.
# ---------------------------------------------------------------------------
resource "google_cloud_run_v2_service" "my_api" {
  project             = var.project_id
  name                = "my-api"
  location            = var.region
  deletion_protection = var.env_name == "prod"

  template {
    service_account = google_service_account.runtime.email

    scaling {
      min_instance_count = var.min_instances
      max_instance_count = var.max_instances
    }

    # Sorties vers les plages privées (base, Redis) par le VPC ; Internet en direct.
    vpc_access {
      network_interfaces {
        network    = google_compute_network.vpc.id
        subnetwork = google_compute_subnetwork.run.id
      }
      egress = "PRIVATE_RANGES_ONLY"
    }

    containers {
      # Image provisoire : le CI la remplacera à chaque déploiement
      image = "us-docker.pkg.dev/cloudrun/container/hello"

      ports { container_port = 8080 }

      env {
        name  = "ENV"
        value = var.env_name
      }
      # IP privée de la base (TCP + TLS) : remplace le socket /cloudsql
      env {
        name  = "DB_HOST"
        value = google_sql_database_instance.db.private_ip_address
      }
      # Pas de mot de passe : l'API se connecte avec l'identité IAM de sa-app-runtime (ADR 0006).

      # Secrets lus au démarrage (version « latest » : une nouvelle version s'applique au prochain déploiement)
      env {
        name = "JWT_SECRET"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.jwt_secret.secret_id
            version = "latest"
          }
        }
      }
      # Bucket privé des fichiers (storage.tf, ADR 0008)
      env {
        name  = "FILES_BUCKET"
        value = google_storage_bucket.files.name
      }
      # Vidéos (videos.tf, ADR 0026) : sessions de dépôt et lancement du job de conversion
      env {
        name  = "VIDEO_UPLOADS_BUCKET"
        value = google_storage_bucket.video_uploads.name
      }
      env {
        name  = "VIDEO_JOB"
        value = local.video_job_name
      }
      env {
        name = "MFA_ENCRYPTION_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.mfa_encryption_key.secret_id
            version = "latest"
          }
        }
      }
      env {
        name = "MAIL_OUTBOX_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.mail_outbox_key.secret_id
            version = "latest"
          }
        }
      }
      # Clé Google Maps Geocoding (geocoding.tf, ADR 0009) : sans elle, l'API refuse les zones des techniciens (503)
      env {
        name = "GOOGLE_MAPS_API_KEY"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.google_maps_api_key.secret_id
            version = "latest"
          }
        }
      }
      # File des e-mails (notifications.tf, ADR 0010) : l'API dépose, le worker envoie (désactivé tant que SendGrid n'est pas configuré)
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
      # Liens des e-mails vers le front
      env {
        name  = "WEB_APP_URL"
        value = local.web_app_url
      }
      # Temps réel (SSE, ADR 0027) : absente = éteint, les écrans gardent leurs relevés
      dynamic "env" {
        for_each = var.realtime_enabled ? ["true"] : []
        content {
          name  = "REALTIME_ENABLED"
          value = env.value
        }
      }
      # Lecture des plaques (plate-reader.tf, ADR 0030) : absente tant qu'elle n'est pas en service
      dynamic "env" {
        for_each = var.plate_reader_created && var.plate_reader_enabled ? [google_cloud_run_v2_service.plate_reader[0].uri] : []
        content {
          name  = "PLATE_READER_URL"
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

  # Image déployée par le CI ; accès public fermé / rouvert par l'interrupteur du bot Telegram ;
  # « scaling » du service (hors template) réécrit par gcloud à chaque déploiement
  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      ingress,
      scaling,
      client,
      client_version,
    ]
  }

  depends_on = [
    google_secret_manager_secret_iam_member.runtime_reads_db,
    google_secret_manager_secret_iam_member.runtime_reads_jwt,
    google_secret_manager_secret_iam_member.runtime_reads_mfa,
    google_secret_manager_secret_iam_member.runtime_reads_mail_outbox,
    google_secret_manager_secret_version.mail_outbox_key,
    google_secret_manager_secret_version.jwt_secret,
    google_secret_manager_secret_version.mfa_encryption_key,
    google_secret_manager_secret_iam_member.runtime_reads_google_maps,
    google_secret_manager_secret_version.google_maps_api_key,
    google_storage_bucket_iam_member.runtime_creates_files,
    google_storage_bucket_iam_member.runtime_reads_files,
    google_service_account_iam_member.runtime_signs_urls,
    google_secret_manager_secret_iam_member.runtime_reads_redis,
    google_secret_manager_secret_version.redis_auth,
  ]
}

# ---------------------------------------------------------------------------
# Service Cloud Run : front web (nom Cloud Run "my-web-app")
# ---------------------------------------------------------------------------
resource "google_cloud_run_v2_service" "my_web_app" {
  project             = var.project_id
  name                = "my-web-app"
  location            = var.region
  deletion_protection = var.env_name == "prod"

  template {
    service_account = google_service_account.web_runtime.email

    scaling {
      min_instance_count = var.min_instances
      max_instance_count = var.max_instances
    }

    containers {
      # Image provisoire : le CI la remplacera à chaque déploiement
      image = "us-docker.pkg.dev/cloudrun/container/hello"

      ports { container_port = 8080 }

      env {
        name  = "ENV"
        value = var.env_name
      }
      # Adresse de l'API, lue par le front côté serveur (process.env.API_URL)
      env {
        name  = "API_URL"
        value = google_cloud_run_v2_service.my_api.uri
      }
    }
  }

  # Image déployée par le CI ; accès public fermé / rouvert par l'interrupteur du bot Telegram ;
  # « scaling » du service (hors template) réécrit par gcloud à chaque déploiement
  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      ingress,
      scaling,
      client,
      client_version,
    ]
  }
}

# Accès public aux deux services (à restreindre plus tard si besoin)
resource "google_cloud_run_v2_service_iam_member" "api_public" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.my_api.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

resource "google_cloud_run_v2_service_iam_member" "web_public" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.my_web_app.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# ---------------------------------------------------------------------------
# Cloud Run Job : migrations de la base (Prisma Migrate), lancé par deploy.yml avant l'API
# Même image que l'API, même compte (sa-app-runtime). Il se connecte avec l'utilisateur propriétaire « app »
# (mot de passe db-password), puis rattache l'utilisateur IAM de l'API au rôle app_runtime (ADR 0006).
# Le CI met à jour l'image avant chaque exécution ; les migrations sont dans apps/api/prisma/migrations.
# ---------------------------------------------------------------------------
resource "google_cloud_run_v2_job" "migrate" {
  project             = var.project_id
  name                = "my-api-migrate"
  location            = var.region
  deletion_protection = var.env_name == "prod"

  template {
    template {
      service_account = google_service_account.runtime.email
      max_retries     = 0 # une migration qui échoue ne doit pas être rejouée automatiquement
      timeout         = "600s"

      vpc_access {
        network_interfaces {
          network    = google_compute_network.vpc.id
          subnetwork = google_compute_subnetwork.run.id
        }
        egress = "PRIVATE_RANGES_ONLY"
      }

      containers {
        # Image provisoire : le CI la remplace par l'image de l'API avant chaque exécution
        image   = "us-docker.pkg.dev/cloudrun/container/hello"
        command = ["node"]
        args    = ["scripts/migrate.mjs"]

        env {
          name  = "ENV"
          value = var.env_name
        }
        env {
          name  = "DB_HOST"
          value = google_sql_database_instance.db.private_ip_address
        }
        env {
          name = "DB_PASSWORD"
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.db_password.secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  # Terraform ne doit pas écraser l'image mise à jour par le CI
  lifecycle {
    ignore_changes = [
      template[0].template[0].containers[0].image,
      client,
      client_version,
    ]
  }

  depends_on = [google_secret_manager_secret_iam_member.runtime_reads_db]
}
