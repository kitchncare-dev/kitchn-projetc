# Registre opérationnel des incidents (ADR 0018) : Firestore natif, multi-région européenne, indépendant de
# Cloud SQL. Collections écrites par l'agent : incidents/, control/.

resource "google_firestore_database" "registry" {
  project                           = var.project_id
  name                              = "(default)"
  location_id                       = var.firestore_location
  type                              = "FIRESTORE_NATIVE"
  concurrency_mode                  = "PESSIMISTIC"
  point_in_time_recovery_enablement = "POINT_IN_TIME_RECOVERY_ENABLED"
  delete_protection_state           = "DELETE_PROTECTION_ENABLED"
  deletion_policy                   = "ABANDON"

  depends_on = [google_project_service.apis]
}

# Interrupteur général, premier niveau (ADR 0020) : lu par l'agent avant toute décision. ACTIVÉ à la création :
# l'agent ne décide rien tant qu'un humain ne l'a pas désactivé. Terraform ne le remet pas en place ensuite
# (il est basculé à la main ou, plus tard, par le pont Telegram).
resource "google_firestore_document" "kill_switch" {
  project     = var.project_id
  database    = google_firestore_database.registry.name
  collection  = "control"
  document_id = "kill_switch"
  fields = jsonencode({
    enabled = { booleanValue = true }
    reason  = { stringValue = "Valeur initiale posée par Terraform" }
    by      = { stringValue = "terraform" }
  })

  lifecycle {
    ignore_changes = [fields]
  }
}

# Mode maintenance : posé par /shutdown (pont Telegram), levé par /start_all quand tout est rallumé. Pendant la
# maintenance, les alertes sont enregistrées sans diagnostic et aucune action ne s'exécute (agent et workflows).
# Créé inactif ; un document absent fait échouer les workflows (refus), d'où sa création ici.
resource "google_firestore_document" "maintenance" {
  project     = var.project_id
  database    = google_firestore_database.registry.name
  collection  = "control"
  document_id = "maintenance"
  fields = jsonencode({
    active = { booleanValue = false }
    by     = { stringValue = "terraform" }
  })

  lifecycle {
    ignore_changes = [fields]
  }
}
