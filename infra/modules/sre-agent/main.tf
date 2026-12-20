# ---------------------------------------------------------------------------
# Agent SRE (AIOps), lots 1 et 2 du plan docs/architecture/aiops/README.md : fondations, identités en lecture
# seule, chaîne d'alertes et registre des incidents. AUCUN droit de modification de l'infrastructure ici.
#
#   main.tf        API, libellés, dépôt d'images
#   identities.tf  comptes de service (ADR 0020) ; remédiation créée DÉSACTIVÉE, sans aucun droit
#   firestore.tf   registre des incidents et interrupteur général
#   pubsub.tf      sre-alerts, abonnement push vers sre-agent, rebut
#   run.tf         service Cloud Run sre-agent
#   watchdog.tf    surveillance de l'agent lui-même (alertes directes par e-mail, jamais par l'agent)
#   github.tf      déploiement de l'image depuis GitHub Actions (facultatif)
#
# Les droits de lecture de sre-agent-sa dans les projets surveillés et le canal Pub/Sub de Monitoring sont
# posés dans le Terraform de chaque projet surveillé (module observability, variables sre_*).
# ---------------------------------------------------------------------------

locals {
  labels = {
    app   = "sre-agent"
    env   = var.env_name
    owner = "kitchn"
  }
  service_name = "sre-agent"
  # Audience des jetons OIDC de Pub/Sub : chaîne fixe (évite la dépendance circulaire avec l'URL du service)
  push_audience = "sre-agent-${var.env_name}"
}

data "google_project" "this" {
  project_id = var.project_id
}

resource "google_project_service" "apis" {
  for_each = toset([
    "run.googleapis.com",
    "pubsub.googleapis.com",
    "firestore.googleapis.com",
    "monitoring.googleapis.com",
    "logging.googleapis.com",
    "aiplatform.googleapis.com",
    # Lot 3 : lecture de l'état des instances Cloud SQL surveillées (appel facturé au projet de l'agent)
    "sqladmin.googleapis.com",
    "artifactregistry.googleapis.com",
    "cloudscheduler.googleapis.com",
    "iam.googleapis.com",
    "iamcredentials.googleapis.com",
    "sts.googleapis.com",
  ])
  project            = var.project_id
  service            = each.value
  disable_on_destroy = false
}

resource "google_artifact_registry_repository" "images" {
  project       = var.project_id
  location      = var.region
  repository_id = "sre-agent"
  format        = "DOCKER"
  description   = "Images du service sre-agent"
  labels        = local.labels

  # Garder les 10 dernières images (retour arrière possible), supprimer le reste
  cleanup_policies {
    id     = "garder-10"
    action = "KEEP"
    most_recent_versions { keep_count = 10 }
  }
  cleanup_policies {
    id     = "supprimer-anciennes"
    action = "DELETE"
    condition { older_than = "2592000s" }
  }

  depends_on = [google_project_service.apis]
}
