# ---------------------------------------------------------------------------
# Réseau privé : la base n'a plus d'IP publique.
# - un VPC dédié à l'application, avec un sous-réseau pour les sorties des services Cloud Run ;
# - un accès privé aux services Google (Private Services Access) : Cloud SQL reçoit une IP
#   interne dans une plage réservée, joignable uniquement depuis ce VPC.
# Plus tard, Memorystore (Redis) sera placé dans ce même VPC.
# Voir docs/architecture/decisions/0005-reseau-prive-cloud-sql.md
# ---------------------------------------------------------------------------

resource "google_project_service" "compute" {
  project            = var.project_id
  service            = "compute.googleapis.com"
  disable_on_destroy = false
}

resource "google_project_service" "servicenetworking" {
  project            = var.project_id
  service            = "servicenetworking.googleapis.com"
  disable_on_destroy = false
}

resource "google_compute_network" "vpc" {
  project                 = var.project_id
  name                    = "app-vpc"
  auto_create_subnetworks = false

  depends_on = [google_project_service.compute]
}

# Sous-réseau utilisé par Cloud Run (Direct VPC egress) : une IP par instance, /24 = large marge.
resource "google_compute_subnetwork" "run" {
  project                  = var.project_id
  name                     = "app-run-subnet"
  region                   = var.region
  network                  = google_compute_network.vpc.id
  ip_cidr_range            = var.run_subnet_cidr
  private_ip_google_access = true
}

# Plage d'adresses réservée aux services gérés par Google (Cloud SQL, plus tard Memorystore).
resource "google_compute_global_address" "private_services" {
  project       = var.project_id
  name          = "app-vpc-private-services"
  purpose       = "VPC_PEERING"
  address_type  = "INTERNAL"
  prefix_length = 20
  network       = google_compute_network.vpc.id
}

resource "google_service_networking_connection" "private_services" {
  network                 = google_compute_network.vpc.id
  service                 = "servicenetworking.googleapis.com"
  reserved_peering_ranges = [google_compute_global_address.private_services.name]
  # Évite un blocage à la destruction (la connexion reste tant que Cloud SQL l'utilise).
  deletion_policy = "ABANDON"

  depends_on = [google_project_service.servicenetworking]
}
