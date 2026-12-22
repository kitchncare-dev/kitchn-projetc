# ---------------------------------------------------------------------------
# Stockage des fichiers (photos et documents des équipements, justificatifs des techniciens).
# Voir docs/architecture/decisions/0008-stockage-fichiers-cloud-storage.md
# - un bucket privé par environnement, dans la même région que l'API ;
# - aucun accès public possible ; l'API seule écrit et lit, avec son compte sa-app-runtime ;
# - les navigateurs n'y accèdent que par des URLs signées de quelques minutes, émises par l'API
#   après contrôle des droits (l'API signe avec son propre compte, sans clé : droit signBlob sur elle-même).
# ---------------------------------------------------------------------------

resource "google_project_service" "storage" {
  project            = var.project_id
  service            = "storage.googleapis.com"
  disable_on_destroy = false
}

# Signature des URLs sans clé privée : l'API demande la signature à IAM Credentials
resource "google_project_service" "iamcredentials" {
  project            = var.project_id
  service            = "iamcredentials.googleapis.com"
  disable_on_destroy = false
}

resource "google_storage_bucket" "files" {
  project  = var.project_id
  name     = "${var.project_id}-files" # nom global unique : préfixé par l'identifiant du projet
  location = var.region

  uniform_bucket_level_access = true       # droits IAM uniquement, pas d'ACL par objet
  public_access_prevention    = "enforced" # aucun objet ne peut devenir public
  force_destroy               = false      # un terraform destroy ne vide jamais le bucket

  # Filet de sécurité : un objet supprimé ou remplacé reste récupérable 30 jours
  soft_delete_policy {
    retention_duration_seconds = 2592000
  }

  labels = {
    env = var.env_name
  }

  depends_on = [google_project_service.storage]
}

# Droits de l'API sur le bucket : créer et lire. Ni remplacement ni suppression (ajout seul, comme en base,
# ADR 0006) : les fichiers ont des noms aléatoires, une nouvelle version = un nouvel objet.
resource "google_storage_bucket_iam_member" "runtime_creates_files" {
  bucket = google_storage_bucket.files.name
  role   = "roles/storage.objectCreator"
  member = "serviceAccount:${google_service_account.runtime.email}"
}

resource "google_storage_bucket_iam_member" "runtime_reads_files" {
  bucket = google_storage_bucket.files.name
  role   = "roles/storage.objectViewer"
  member = "serviceAccount:${google_service_account.runtime.email}"
}

# Seule exception à l'ajout seul (ADR 0025) : le worker efface les médias d'intervention (pièces jointes, photos
# des messages et du compte rendu) 7 jours après la clôture de leur demande. Rôle limité à la suppression, et
# condition IAM sur le préfixe `ephemeral/` : justificatifs, documents d'équipement, photos d'accès et de profil
# (préfixe `org/`) restent impossibles à effacer pour l'application. Le filet de suppression réversible (30 jours)
# s'applique aussi à ces effacements.
resource "google_project_iam_custom_role" "media_retention" {
  project     = var.project_id
  role_id     = "appMediaRetentionDelete"
  title       = "Effacement des médias d'intervention (rétention)"
  description = "Effacer un objet du bucket des fichiers ; lié avec une condition sur le préfixe ephemeral/ (ADR 0025)"
  permissions = ["storage.objects.delete"]
}

resource "google_storage_bucket_iam_member" "runtime_deletes_ephemeral_media" {
  bucket = google_storage_bucket.files.name
  role   = google_project_iam_custom_role.media_retention.id
  member = "serviceAccount:${google_service_account.runtime.email}"

  condition {
    title       = "medias-ephemeres-seulement"
    description = "Médias d'intervention seulement (préfixe ephemeral/, ADR 0025)"
    expression  = "resource.name.startsWith(\"projects/_/buckets/${google_storage_bucket.files.name}/objects/ephemeral/\")"
  }
}

# L'API signe les URLs de téléchargement avec sa propre identité (iam.serviceAccounts.signBlob sur elle-même)
resource "google_service_account_iam_member" "runtime_signs_urls" {
  service_account_id = google_service_account.runtime.name
  role               = "roles/iam.serviceAccountTokenCreator"
  member             = "serviceAccount:${google_service_account.runtime.email}"

  depends_on = [google_project_service.iamcredentials]
}
