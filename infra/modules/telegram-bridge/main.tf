# ---------------------------------------------------------------------------
# Pont Telegram -> GitHub (service Cloud Run "telegram-bridge"), projet dev uniquement.
# Code : ops/telegram-bridge. Image déployée par le workflow deploy-bridge.
#
# Les secrets sont créés ici VIDES (une valeur provisoire « A_REMPLACER ») :
# les vraies valeurs sont ajoutées à la main avec « gcloud secrets versions add »
# (voir ops/telegram-bridge/README.md). Elles n'apparaissent donc jamais dans l'état Terraform.
# ---------------------------------------------------------------------------

locals {
  secrets = {
    TELEGRAM_BOT_TOKEN      = "telegram-bot-token"
    TELEGRAM_WEBHOOK_SECRET = "telegram-webhook-secret"
    TELEGRAM_OWNER_ID       = "telegram-owner-id"
    GITHUB_TOKEN            = "telegram-bridge-github-token"
  }
}

# Identité du bridge : ne peut que lire ses 4 secrets
resource "google_service_account" "bridge" {
  project      = var.project_id
  account_id   = "sa-telegram-bridge"
  display_name = "Runtime Cloud Run - telegram-bridge"
}

resource "google_secret_manager_secret" "bridge" {
  for_each  = local.secrets
  project   = var.project_id
  secret_id = each.value

  replication {
    auto {}
  }
}

# Version provisoire, pour que Cloud Run puisse démarrer avant que tu saisisses les vraies valeurs.
# Terraform ne la modifie plus ensuite (ignore_changes).
resource "google_secret_manager_secret_version" "placeholder" {
  for_each    = google_secret_manager_secret.bridge
  secret      = each.value.id
  secret_data = each.key == "TELEGRAM_OWNER_ID" ? "0" : "A_REMPLACER"

  lifecycle {
    ignore_changes = [secret_data, enabled]
  }
}

# Mot de passe de la route /alert (alertes Cloud Monitoring, ADR 0016) : généré ici, car Terraform doit aussi le
# donner au canal de notification (même pratique que les autres secrets générés du module app).
resource "random_password" "alert_webhook" {
  length  = 40
  special = false
}

resource "google_secret_manager_secret" "alert_webhook" {
  project   = var.project_id
  secret_id = "monitoring-alert-webhook-password"

  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "alert_webhook" {
  secret      = google_secret_manager_secret.alert_webhook.id
  secret_data = random_password.alert_webhook.result
}

resource "google_secret_manager_secret_iam_member" "bridge_reads_alert_webhook" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.alert_webhook.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.bridge.email}"
}

resource "google_secret_manager_secret_iam_member" "bridge_reads" {
  for_each  = google_secret_manager_secret.bridge
  project   = var.project_id
  secret_id = each.value.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.bridge.email}"
}

resource "google_cloud_run_v2_service" "bridge" {
  project             = var.project_id
  name                = "telegram-bridge"
  location            = var.region
  deletion_protection = false

  template {
    service_account = google_service_account.bridge.email

    scaling {
      min_instance_count = 0
      max_instance_count = 1
    }

    containers {
      # Image provisoire : le workflow deploy-bridge la remplace
      image = "us-docker.pkg.dev/cloudrun/container/hello"
      ports { container_port = 8080 }

      # CPU alloué en permanence : /start_all attend Redis (5 à 15 minutes) après avoir répondu à Telegram
      resources {
        cpu_idle = false
        limits = {
          cpu    = "1"
          memory = "512Mi"
        }
      }

      env {
        name  = "GITHUB_REPO"
        value = var.github_repo
      }
      # Interrupteur de l'environnement (/shutdown, /start_all, /etat)
      env {
        name  = "GCP_PROJECT_ID"
        value = var.project_id
      }
      env {
        name  = "GCP_REGION"
        value = var.region
      }
      env {
        name  = "SQL_INSTANCE"
        value = var.sql_instance_name
      }
      env {
        name  = "REDIS_INSTANCE"
        value = var.redis_instance_name
      }
      env {
        name  = "REDIS_SPEC"
        value = var.redis_create_spec
      }
      env {
        name  = "REDIS_SECRET"
        value = var.redis_auth_secret_id
      }

      # Agent SRE (lot 5) : diagnostics et approbations
      env {
        name  = "SRE_AGENT_URL"
        value = var.sre_agent_url
      }
      env {
        name  = "SRE_AGENT_AUDIENCE"
        value = var.sre_agent_audience
      }
      env {
        name  = "SRE_AGENT_SERVICE_ACCOUNT"
        value = var.sre_agent_service_account
      }

      # Alertes Cloud Monitoring (route /alert, ADR 0016)
      env {
        name = "ALERT_WEBHOOK_PASSWORD"
        value_source {
          secret_key_ref {
            secret  = google_secret_manager_secret.alert_webhook.secret_id
            version = "latest"
          }
        }
      }

      dynamic "env" {
        for_each = local.secrets
        content {
          name = env.key
          value_source {
            secret_key_ref {
              secret  = google_secret_manager_secret.bridge[env.key].secret_id
              version = "latest"
            }
          }
        }
      }
    }
  }

  # Terraform ne doit pas écraser l'image déployée par le workflow
  lifecycle {
    ignore_changes = [
      template[0].containers[0].image,
      scaling, # réécrit par gcloud à chaque déploiement
      client,
      client_version,
    ]
  }

  depends_on = [
    google_secret_manager_secret_iam_member.bridge_reads,
    google_secret_manager_secret_iam_member.bridge_reads_alert_webhook,
    google_secret_manager_secret_version.alert_webhook,
    google_secret_manager_secret_version.placeholder,
  ]
}

# Telegram doit pouvoir appeler le webhook sans compte Google.
# La protection est faite par le bridge : jeton secret du webhook + identifiant du propriétaire.
resource "google_cloud_run_v2_service_iam_member" "bridge_public" {
  project  = var.project_id
  location = var.region
  name     = google_cloud_run_v2_service.bridge.name
  role     = "roles/run.invoker"
  member   = "allUsers"
}

# ---------------------------------------------------------------------------
# Interrupteur de l'environnement : droits du bridge, limités au strict nécessaire
# - lire et modifier les 3 services de l'application (accès public, instances minimum) ;
# - agir au nom de leurs comptes de service (exigé par Cloud Run pour modifier un service) ;
# - lire le réseau VPC (exigé par Cloud Run pour modifier un service relié au VPC : my-api, my-api-worker) ;
# - lire et arrêter / démarrer la base (rôle personnalisé : 2 permissions seulement) ;
# - lire le nombre d'instances en marche pour /etat (rôle personnalisé : 1 permission).
# ---------------------------------------------------------------------------
resource "google_cloud_run_v2_service_iam_member" "bridge_switches_services" {
  for_each = toset(var.switchable_services)
  project  = var.project_id
  location = var.region
  name     = each.value
  role     = "roles/run.developer"
  member   = "serviceAccount:${google_service_account.bridge.email}"
}

resource "google_service_account_iam_member" "bridge_acts_as_app" {
  for_each           = toset(var.app_service_account_emails)
  service_account_id = "projects/${var.project_id}/serviceAccounts/${each.value}"
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${google_service_account.bridge.email}"
}

# Modifier un service relié au VPC (Direct VPC egress) exige de pouvoir lire le réseau, comme pour le
# compte de déploiement (deploy_network_viewer) : sans ce droit, /start_all et /shutdown reçoivent un 403.
resource "google_project_iam_member" "bridge_network_viewer" {
  project = var.project_id
  role    = "roles/compute.networkViewer"
  member  = "serviceAccount:${google_service_account.bridge.email}"
}

# /etat : nombre d'instances en marche par service (métrique Cloud Monitoring
# run.googleapis.com/container/instance_count), en lecture seule.
resource "google_project_iam_custom_role" "bridge_status_reader" {
  project     = var.project_id
  role_id     = "telegramBridgeStatusReader"
  title       = "Lecture du nombre d'instances (telegram-bridge)"
  description = "Lire les métriques Cloud Monitoring (nombre d'instances Cloud Run) pour la commande /etat"
  permissions = ["monitoring.timeSeries.list"]
}

resource "google_project_iam_member" "bridge_reads_instance_count" {
  project = var.project_id
  role    = google_project_iam_custom_role.bridge_status_reader.id
  member  = "serviceAccount:${google_service_account.bridge.email}"
}

resource "google_project_iam_custom_role" "bridge_database_switch" {
  project     = var.project_id
  role_id     = "telegramBridgeDatabaseSwitch"
  title       = "Interrupteur de la base (telegram-bridge)"
  description = "Lire l'instance Cloud SQL et changer sa politique d'activation (arrêt / démarrage)"
  permissions = ["cloudsql.instances.get", "cloudsql.instances.update"]
}

resource "google_project_iam_member" "bridge_switches_database" {
  project = var.project_id
  role    = google_project_iam_custom_role.bridge_database_switch.id
  member  = "serviceAccount:${google_service_account.bridge.email}"
}

# Redis : lire, supprimer, recréer l'instance et lire son mot de passe (pour le copier dans redis-auth).
# Créer une instance en accès aux services privés demande aussi de lire le réseau (compute.networkViewer,
# ci-dessus) et la connexion de service networking. L'instance est créée avec un mot de passe (authEnabled) :
# Memorystore exige alors aussi redis.instances.updateAuth, sinon la création répond 403.
resource "google_project_iam_custom_role" "bridge_redis_switch" {
  count       = var.redis_instance_name == "" ? 0 : 1
  project     = var.project_id
  role_id     = "telegramBridgeRedisSwitch"
  title       = "Interrupteur de Redis (telegram-bridge)"
  description = "Supprimer et recréer l'instance Memorystore de l'environnement dev, lire son mot de passe"
  permissions = [
    "redis.instances.get",
    "redis.instances.create",
    "redis.instances.delete",
    "redis.instances.getAuthString",
    "redis.instances.updateAuth",
    "redis.operations.get",
    "servicenetworking.services.get",
  ]
}

resource "google_project_iam_member" "bridge_switches_redis" {
  count   = var.redis_instance_name == "" ? 0 : 1
  project = var.project_id
  role    = google_project_iam_custom_role.bridge_redis_switch[0].id
  member  = "serviceAccount:${google_service_account.bridge.email}"
}

# Ajouter une version au secret redis-auth (nouveau mot de passe), sans pouvoir lire les anciennes
resource "google_secret_manager_secret_iam_member" "bridge_adds_redis_auth" {
  count     = var.redis_auth_secret_id == "" ? 0 : 1
  project   = var.project_id
  secret_id = var.redis_auth_secret_id
  role      = "roles/secretmanager.secretVersionAdder"
  member    = "serviceAccount:${google_service_account.bridge.email}"
}

# Lecture des images de l'application : sans elle, toute nouvelle révision (worker à 0 / 1 instance, raccordement
# au nouveau Redis) est refusée (artifactregistry.repositories.downloadArtifacts)
resource "google_artifact_registry_repository_iam_member" "bridge_reads_images" {
  project    = var.project_id
  location   = var.region
  repository = var.artifact_repo_id
  role       = "roles/artifactregistry.reader"
  member     = "serviceAccount:${google_service_account.bridge.email}"
}

# Le compte de déploiement GitHub peut déployer le bridge avec son identité
resource "google_service_account_iam_member" "deploy_acts_as_bridge" {
  service_account_id = google_service_account.bridge.name
  role               = "roles/iam.serviceAccountUser"
  member             = "serviceAccount:${var.deploy_sa_email}"
}
