# ---------------------------------------------------------------------------
# Règles d'alerte (ADR 0016). Chaque règle porte une documentation : cause probable et premières
# vérifications. Ce texte est envoyé avec l'alerte (Telegram, e-mail) et servira de consigne à l'agent
# administrateur (temps 3).
# Dev : pas de sourdine pendant /shutdown (choix du propriétaire) ; les alertes de disponibilité, de base et
# de worker partent donc aussi pendant l'arrêt.
# ---------------------------------------------------------------------------

locals {
  env_label = upper(var.env_name)

  # Ressource Cloud SQL et Redis dans les filtres classiques
  db_filter    = "resource.type=\"cloudsql_database\" AND resource.label.database_id=\"${local.db_id}\""
  redis_filter = "resource.type=\"redis_instance\" AND resource.label.instance_id=monitoring.regex.full_match(\".*/${local.redis_id}\")"

  uptime_docs = {
    api = <<-EOT
      L'API (${var.api_service}) ne répond plus à /health depuis plusieurs régions.
      Vérifier : état et dernière révision du service Cloud Run ${var.api_service} (déploiement en échec, révision qui ne démarre pas), journaux de démarrage, accès public (en dev, /shutdown ferme l'accès : /etat sur Telegram).
    EOT
    db  = <<-EOT
      L'API ne joint plus la base (/dbup en échec) alors qu'elle peut répondre.
      Vérifier : état de l'instance Cloud SQL ${var.db_instance_name} (arrêtée, en maintenance, saturée), connexions, journaux de ${var.api_service} (erreurs Prisma). En dev, /shutdown arrête la base.
    EOT
    web = <<-EOT
      Le front (${var.web_service}) ne répond plus à /api/health.
      Vérifier : état et dernière révision du service Cloud Run ${var.web_service}, journaux de démarrage, accès public.
    EOT
  }
}

# ---------------- Disponibilité ----------------

resource "google_monitoring_alert_policy" "uptime" {
  for_each = local.uptime_checks

  project      = var.project_id
  display_name = "[${local.env_label}] ${each.value.name} injoignable"
  combiner     = "OR"
  severity     = "CRITICAL"

  conditions {
    display_name = "Échec dans plus d'une région"
    condition_threshold {
      # Recommandation Google : alerter quand le test échoue depuis plus d'une région
      filter          = "metric.type=\"monitoring.googleapis.com/uptime_check/check_passed\" AND resource.type=\"uptime_url\" AND metric.label.check_id=\"${google_monitoring_uptime_check_config.health[each.key].uptime_check_id}\""
      comparison      = "COMPARISON_GT"
      threshold_value = 1
      duration        = each.key == "db" ? "180s" : "120s"
      aggregations {
        alignment_period     = "1200s"
        per_series_aligner   = "ALIGN_NEXT_OLDER"
        cross_series_reducer = "REDUCE_COUNT_FALSE"
        group_by_fields      = ["resource.label.*"]
      }
      trigger { count = 1 }
    }
  }

  documentation {
    content   = local.uptime_docs[each.key]
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "1800s" }
  notification_channels = local.channels
}

# ---------------- API : erreurs et lenteur ----------------

resource "google_monitoring_alert_policy" "api_errors" {
  project      = var.project_id
  display_name = "[${local.env_label}] Erreurs serveur de l'API"
  combiner     = "OR"
  severity     = "ERROR"

  conditions {
    display_name = "Plus de ${var.error_ratio_threshold * 100} % de réponses 5xx sur 5 min"
    condition_prometheus_query_language {
      query    = <<-EOT
        (
          sum(rate(run_googleapis_com:request_count{monitored_resource="cloud_run_revision",service_name="${var.api_service}",response_code_class="5xx"}[5m]))
          /
          sum(rate(run_googleapis_com:request_count{monitored_resource="cloud_run_revision",service_name="${var.api_service}"}[5m]))
        ) > ${var.error_ratio_threshold}
        and
        sum(increase(run_googleapis_com:request_count{monitored_resource="cloud_run_revision",service_name="${var.api_service}"}[5m])) > ${var.error_ratio_min_requests}
      EOT
      duration = "0s"
    }
  }

  documentation {
    content   = <<-EOT
      Plus de ${var.error_ratio_threshold * 100} % des requêtes de ${var.api_service} finissent en erreur 5xx.
      Vérifier : journaux ERROR de ${var.api_service} sur les 15 dernières minutes, déploiement récent (révision à revenir en arrière), état de la base et de Redis.
    EOT
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "1800s" }
  notification_channels = local.channels
}

resource "google_monitoring_alert_policy" "api_latency" {
  project      = var.project_id
  display_name = "[${local.env_label}] Lenteur de l'API"
  combiner     = "OR"
  severity     = "WARNING"

  conditions {
    display_name = "Latence p95 > ${var.latency_p95_ms} ms pendant 10 min"
    condition_threshold {
      # Hors flux temps réel (log-metrics.tf) ; cette métrique est en secondes
      filter          = "metric.type=\"logging.googleapis.com/user/${google_logging_metric.api_latency.name}\" AND resource.type=\"cloud_run_revision\""
      comparison      = "COMPARISON_GT"
      threshold_value = var.latency_p95_ms / 1000
      duration        = "600s"
      aggregations {
        alignment_period     = "300s"
        per_series_aligner   = "ALIGN_DELTA"
        cross_series_reducer = "REDUCE_PERCENTILE_95"
        group_by_fields      = ["resource.label.service_name"]
      }
      trigger { count = 1 }
    }
  }

  documentation {
    content   = <<-EOT
      95 % des requêtes de ${var.api_service} mettent plus de ${var.latency_p95_ms} ms depuis 10 minutes.
      Vérifier : CPU et connexions de la base, démarrages à froid (instances), requêtes lentes dans les journaux, pic de trafic.
    EOT
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "1800s" }
  notification_channels = local.channels
}

# ---------------- Worker et migrations ----------------

resource "google_monitoring_alert_policy" "worker_down" {
  project      = var.project_id
  display_name = "[${local.env_label}] Worker arrêté"
  combiner     = "OR"
  severity     = "ERROR"

  conditions {
    display_name = "Aucune instance de ${var.worker_service} pendant 10 min"
    condition_prometheus_query_language {
      # « or vector(0) » : sans instance, la série disparaît ; on la remplace par 0 pour pouvoir alerter
      query    = "(sum(run_googleapis_com:container_instance_count{monitored_resource=\"cloud_run_revision\",service_name=\"${var.worker_service}\"}) or vector(0)) < 1"
      duration = "600s"
    }
  }

  documentation {
    content   = <<-EOT
      Le worker (${var.worker_service}) n'a plus d'instance : les e-mails, la diffusion des demandes et les tâches planifiées ne tournent plus.
      Vérifier : nombre minimal d'instances du service (1 attendu), dernière révision, journaux de démarrage (connexion Redis ou base). En dev, /shutdown met le worker à 0.
    EOT
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "1800s" }
  notification_channels = local.channels
}

resource "google_monitoring_alert_policy" "migration_failed" {
  project      = var.project_id
  display_name = "[${local.env_label}] Migration de base échouée"
  combiner     = "OR"
  severity     = "ERROR"

  conditions {
    display_name = "Exécution en échec du Job ${var.migrate_job}"
    condition_prometheus_query_language {
      query    = "sum(increase(run_googleapis_com:job_completed_execution_count{monitored_resource=\"cloud_run_job\",job_name=\"${var.migrate_job}\",result=\"failed\"}[10m])) > 0"
      duration = "0s"
    }
  }

  documentation {
    content   = <<-EOT
      Une exécution du Job ${var.migrate_job} a échoué : le déploiement s'est arrêté avant la nouvelle version, ou la base n'est pas à jour.
      Vérifier : journaux de l'exécution (migration Prisma en erreur, base arrêtée), dernier run du workflow deploy.
    EOT
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "3600s" }
  notification_channels = local.channels
}

# ---------------- Base et Redis ----------------

locals {
  saturation = {
    db_cpu = {
      name      = "Base : CPU > 80 %"
      filter    = "metric.type=\"cloudsql.googleapis.com/database/cpu/utilization\" AND ${local.db_filter}"
      threshold = 0.8
      duration  = "900s"
      doc       = "Le CPU de la base ${var.db_instance_name} dépasse 80 % depuis 15 minutes. Vérifier : requêtes lentes, pic de trafic, palier de l'instance."
    }
    db_memory = {
      name      = "Base : mémoire > 90 %"
      filter    = "metric.type=\"cloudsql.googleapis.com/database/memory/utilization\" AND ${local.db_filter}"
      threshold = 0.9
      duration  = "900s"
      doc       = "La mémoire de la base ${var.db_instance_name} dépasse 90 % depuis 15 minutes. Vérifier : nombre de connexions, palier de l'instance."
    }
    db_disk = {
      name      = "Base : disque > 80 %"
      filter    = "metric.type=\"cloudsql.googleapis.com/database/disk/utilization\" AND ${local.db_filter}"
      threshold = 0.8
      duration  = "300s"
      doc       = "Le disque de la base ${var.db_instance_name} est rempli à plus de 80 %. Vérifier : croissance des tables, augmentation automatique du stockage."
    }
    redis_memory = {
      name      = "Redis : mémoire > 80 %"
      filter    = "metric.type=\"redis.googleapis.com/stats/memory/usage_ratio\" AND ${local.redis_filter}"
      threshold = 0.8
      duration  = "900s"
      doc       = "La mémoire de Redis (${var.redis_instance_name}) dépasse 80 % depuis 15 minutes : files de tâches qui s'accumulent ou tâches terminées non purgées. Vérifier : worker en vie, taille des files."
    }
  }
}

# Connexions : l'API et le worker en ouvrent 5 par instance. Épuisées, chaque nouvelle requête échoue.
resource "google_monitoring_alert_policy" "db_connections" {
  project      = var.project_id
  display_name = "[${local.env_label}] Base : connexions presque épuisées"
  combiner     = "OR"
  severity     = "ERROR"

  conditions {
    display_name = "Plus de ${var.db_connections_threshold} connexions pendant 5 min"
    condition_threshold {
      filter          = "metric.type=\"cloudsql.googleapis.com/database/postgresql/num_backends\" AND ${local.db_filter}"
      comparison      = "COMPARISON_GT"
      threshold_value = var.db_connections_threshold
      duration        = "300s"
      aggregations {
        alignment_period     = "60s"
        per_series_aligner   = "ALIGN_MEAN"
        cross_series_reducer = "REDUCE_SUM"
      }
      trigger { count = 1 }
    }
  }

  documentation {
    content   = "Plus de ${var.db_connections_threshold} connexions ouvertes sur ${var.db_instance_name} depuis 5 minutes. Vérifier : nombre d'instances de l'API (5 connexions chacune), palier de l'instance. Ne pas ajouter d'instances. Fiche : docs/architecture/procedures-incident.md, section 3."
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "1800s" }
  notification_channels = local.channels
}

resource "google_monitoring_alert_policy" "saturation" {
  for_each = local.saturation

  project      = var.project_id
  display_name = "[${local.env_label}] ${each.value.name}"
  combiner     = "OR"
  severity     = "ERROR"

  conditions {
    display_name = each.value.name
    condition_threshold {
      filter          = each.value.filter
      comparison      = "COMPARISON_GT"
      threshold_value = each.value.threshold
      duration        = each.value.duration
      aggregations {
        alignment_period   = "60s"
        per_series_aligner = "ALIGN_MEAN"
      }
      trigger { count = 1 }
    }
  }

  documentation {
    content   = each.value.doc
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "1800s" }
  notification_channels = local.channels
}

# ---------------- Journaux ----------------

resource "google_monitoring_alert_policy" "error_logs" {
  project      = var.project_id
  display_name = "[${local.env_label}] Pic d'erreurs dans les journaux"
  combiner     = "OR"
  severity     = "WARNING"

  conditions {
    display_name = "Plus de ${var.error_logs_threshold} lignes ERROR en 5 min sur un service"
    condition_threshold {
      filter          = "metric.type=\"logging.googleapis.com/user/${google_logging_metric.error_logs.name}\" AND resource.type=\"cloud_run_revision\""
      comparison      = "COMPARISON_GT"
      threshold_value = var.error_logs_threshold
      duration        = "0s"
      aggregations {
        alignment_period     = "300s"
        per_series_aligner   = "ALIGN_SUM"
        cross_series_reducer = "REDUCE_SUM"
        group_by_fields      = ["metric.label.service_name"]
      }
      trigger { count = 1 }
    }
  }

  documentation {
    content   = <<-EOT
      Un service (API, front ou worker) écrit beaucoup d'erreurs dans ses journaux.
      Vérifier : journaux ERROR du service concerné (le nom est dans l'alerte), déploiement récent, dépendances (base, Redis, SendGrid, Google Maps).
    EOT
    mime_type = "text/markdown"
  }
  alert_strategy { auto_close = "1800s" }
  notification_channels = local.channels
}
