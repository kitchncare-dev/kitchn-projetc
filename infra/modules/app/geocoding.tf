# ---------------------------------------------------------------------------
# Géocodage des adresses (zones des techniciens, établissements ; F11).
# Voir docs/architecture/decisions/0009-geocodage-google-maps.md
# - clé d'API Google créée par Terraform, restreinte à la seule API Geocoding ;
# - rangée dans Secret Manager, lue uniquement par sa-app-runtime (variable GOOGLE_MAPS_API_KEY de my-api) ;
# - appel serveur uniquement (jamais exposée au navigateur).
# Comme les autres secrets générés, la valeur de la clé figure dans l'état Terraform.
# ---------------------------------------------------------------------------

resource "google_project_service" "apikeys" {
  project            = var.project_id
  service            = "apikeys.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "geocoding" {
  project            = var.project_id
  service            = "geocoding-backend.googleapis.com"
  disable_on_destroy = false
}

resource "google_apikeys_key" "geocoding" {
  project      = var.project_id
  name         = "geocoding-${var.env_name}" # identifiant : minuscules, chiffres et tirets
  display_name = "Géocodage API (${var.env_name})"

  restrictions {
    # Seule l'API Geocoding est autorisée avec cette clé
    api_targets {
      service = "geocoding-backend.googleapis.com"
    }
  }

  depends_on = [
    google_project_service.apikeys,
    google_project_service.geocoding,
  ]
}

resource "google_secret_manager_secret" "google_maps_api_key" {
  project   = var.project_id
  secret_id = "google-maps-api-key"
  replication {
    auto {}
  }
}

resource "google_secret_manager_secret_version" "google_maps_api_key" {
  secret      = google_secret_manager_secret.google_maps_api_key.id
  secret_data = google_apikeys_key.geocoding.key_string
}

resource "google_secret_manager_secret_iam_member" "runtime_reads_google_maps" {
  project   = var.project_id
  secret_id = google_secret_manager_secret.google_maps_api_key.secret_id
  role      = "roles/secretmanager.secretAccessor"
  member    = "serviceAccount:${google_service_account.runtime.email}"
}
