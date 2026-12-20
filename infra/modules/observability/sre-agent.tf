# ---------------------------------------------------------------------------
# Raccordement à l'agent SRE (ADR 0018, 0020 ; plan AIOps, lots 1 et 2). Inactif si les variables sre_* sont vides.
# - Canal Pub/Sub ajouté à TOUTES les règles d'alerte, EN PLUS de l'e-mail et de Telegram (canaux humains gardés).
# - sre-agent-sa : lecture seule sur ce projet (Cloud Run, Cloud SQL, Redis, métriques, journaux). Aucune connexion à la base (pas de cloudsql.client), aucune
#   modification. Les droits d'action (lots 4 et 5) attendent l'acceptation des ADR 0020 à 0022.
# Le droit de publier sur le sujet est donné dans le projet AIOps (module sre-agent, monitored_projects) à
# l'agent de notification Monitoring de ce projet.
# ---------------------------------------------------------------------------

resource "google_monitoring_notification_channel" "sre_agent" {
  count        = var.sre_alerts_topic != "" ? 1 : 0
  project      = var.project_id
  display_name = "Agent SRE (${var.env_name})"
  type         = "pubsub"
  labels = {
    topic = var.sre_alerts_topic
  }
  depends_on = [google_project_service.monitoring]
}

resource "google_project_iam_member" "sre_agent_read" {
  for_each = var.sre_agent_service_account != "" ? toset([
    "roles/monitoring.viewer",
    "roles/logging.viewer",
    "roles/run.viewer",
    "roles/cloudsql.viewer",
    # Lot 3 bis : état et configuration de Redis (Memorystore) pour le diagnostic, lecture seule
    "roles/redis.viewer",
  ]) : toset([])
  project = var.project_id
  role    = each.value
  member  = "serviceAccount:${var.sre_agent_service_account}"
}
