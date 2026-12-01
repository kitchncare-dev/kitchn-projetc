# 0005 : Base Cloud SQL sur réseau privé, sans IP publique

- **Date** : 2026-12-01
- **Statut** : acceptée (deux étapes appliquées en dev le 2026-12-01 ; prod à faire avant sa mise en service)

## Contexte
L'instance `monapp-<env>-db` a été créée avec une **IP publique** (défaut de Cloud SQL). Sans réseau autorisé, elle n'accepte que les connexions passant par le proxy Cloud SQL avec un compte IAM ; mais elle reste exposée sur Internet, ce que la spécification et la politique du projet excluent.

## Décision
- Un **VPC dédié** `app-vpc` par projet (dev, prod), avec un sous-réseau `app-run-subnet` (`10.10.0.0/24`) pour les sorties de Cloud Run.
- **Private Services Access** : une plage interne (`/20`) réservée aux services gérés de Google, appairée au VPC. Cloud SQL y reçoit une **IP privée**. Memorystore (Redis, `0003`) y sera placé plus tard.
- **IP publique de la base désactivée** (`ipv4_enabled = false`), **TLS obligatoire** (`ssl_mode = ENCRYPTED_ONLY`).
- Les services Cloud Run `my-api` et le Job `my-api-migrate` sortent vers le VPC par **Direct VPC egress** (pas de connecteur à payer), uniquement pour les plages privées (`PRIVATE_RANGES_ONLY`) ; le reste du trafic sort directement.
- Le front `my-web-app` n'est **pas** relié au VPC : il ne parle qu'à l'API.
- Le socket `/cloudsql` disparaît : l'API se connecte en TCP à l'IP privée.

Alternative écartée : **Private Service Connect**, plus récent mais plus complexe à mettre en place ; Private Services Access suffit pour un seul VPC.

## Mise en œuvre (fichiers réservés à l'humain)
Proposition complète préparée hors du dépôt : `infra/modules/app/network.tf` (nouveau), `infra/modules/app/main.tf`, `variables.tf`, `outputs.tf`, et un droit `roles/compute.networkViewer` pour le compte de déploiement dans `infra/modules/github-deploy/main.tf`.

Ordre, **en dev d'abord** :
1. **Étape 1** (`db_public_ip = true`, valeur par défaut) : `terraform plan` dans `infra/envs/dev`. Le plan doit **créer** le réseau, la plage, l'appairage, l'utilisateur IAM, le droit réseau, et **modifier** (jamais détruire) l'instance, `my-api` et `my-api-migrate`. Puis `apply`. L'ajout de l'IP privée **redémarre l'instance** (quelques minutes de coupure).
2. Relancer `deploy.yml` (ou attendre le prochain déploiement de l'API) : vérifier `/health`, puis les journaux du Job de migration.
3. **Étape 2** : dans `infra/envs/dev/main.tf`, passer `db_public_ip = false` au module `app`, `plan`, `apply`. Vérifier dans la console : plus d'« Adresse IP publique » sur l'instance.
4. Même chose en prod, avant le premier déploiement.

Important : `deploy.yml` déploie avec `gcloud run deploy --image`, qui conserve la configuration réseau posée par Terraform.

## Conséquences
- **`gcloud sql connect` depuis Cloud Shell ne fonctionne plus** (il passe par l'IP publique). Pour consulter la base : **Cloud SQL Studio** dans la console (à vérifier sur l'instance privée) ; à défaut, une petite VM temporaire dans `app-vpc` joignable par IAP (`gcloud compute ssh --tunnel-through-iap`), supprimée après usage.
- Une IP privée ne peut plus être retirée d'une instance : décision durable.
- Coût : VPC, appairage et Direct VPC egress sont gratuits ; seul le trafic réseau est facturé.
- La CI ne peut toujours pas joindre la base : les tests utilisent un PostgreSQL jetable (`0002`).
