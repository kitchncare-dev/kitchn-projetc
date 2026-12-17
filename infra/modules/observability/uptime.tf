# ---------------------------------------------------------------------------
# Tests de disponibilité vus de l'extérieur, depuis plusieurs régions Google.
# Chaque test est une vraie requête : en dev, il réveille Cloud Run et l'empêche de redescendre à 0 instance.
# Fréquence, régions et tests retenus se règlent par environnement (uptime_period, uptime_regions, uptime_checks).
# /health : l'API répond (sans la base) ; /dbup : l'API joint la base ; /api/health : le front répond.
# Ces routes répondent {"status": "OK"} (CLAUDE.md : réponse figée).
# ---------------------------------------------------------------------------

locals {
  all_uptime_checks = {
    api = { name = "API (/health)", host = local.api_host, path = "/health" }
    db  = { name = "Base, via l'API (/dbup)", host = local.api_host, path = "/dbup" }
    web = { name = "Front (/api/health)", host = local.web_host, path = "/api/health" }
  }
  uptime_checks = { for k, v in local.all_uptime_checks : k => v if contains(var.uptime_checks, k) }
}

resource "google_monitoring_uptime_check_config" "health" {
  for_each = local.uptime_checks

  project      = var.project_id
  display_name = "${each.value.name} - ${var.env_name}"
  period       = var.uptime_period
  # Vide : toutes les régions ; sinon au moins 3 régions (exigence Google)
  selected_regions = var.uptime_regions
  timeout      = "10s"

  http_check {
    path           = each.value.path
    port           = 443
    use_ssl        = true
    validate_ssl   = true
    request_method = "GET"
    accepted_response_status_codes {
      status_class = "STATUS_CLASS_2XX"
    }
  }

  content_matchers {
    content = "OK"
    matcher = "CONTAINS_STRING"
  }

  monitored_resource {
    type = "uptime_url"
    labels = {
      project_id = var.project_id
      host       = each.value.host
    }
  }

  depends_on = [google_project_service.monitoring]
}
