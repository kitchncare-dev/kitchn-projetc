# 0009 : Géocodage des adresses avec Google Maps, positions dans PostGIS

- **Date** : 2026-12-03
- **Statut** : acceptée (fournisseur choisi par le propriétaire le 2026-12-03 : Google Maps Geocoding ; territoire : France métropolitaine, R13)
- **Précise** : `0003-stack-marketplace.md` (ligne « Cartographie »)
- **Fournisseur remplacé** le 2026-12-18 par `0017-adresses-api-adresse-etat.md` (API Adresse de l'État, suggestions et vérification) ; le stockage PostGIS et les calculs de distance restent ceux de cet ADR

## Contexte
F11 définit la zone d'intervention d'un technicien (adresse de départ + rayon, départements entiers) et F14 cherchera les techniciens proches d'un établissement. Il faut donc transformer une adresse postale en coordonnées (géocodage), puis calculer des distances en base.
Contraintes : lancement en **France métropolitaine uniquement** (R13, décision du 2026-12-03) ; un agent ne choisit pas de fournisseur ; aucune clé dans le dépôt.

## Décision

### Fournisseur
- **Google Maps Geocoding API** (choix du propriétaire, 2026-12-03 ; alternative écartée : API Adresse de l'État, gratuite mais limitée à la France).
- Appel serveur uniquement, depuis l'API (`apps/api/src/modules/geocoding/`) : recherche limitée au pays et au code postal de l'adresse (`components=country:FR|postal_code:…`), langue française, délai de 5 secondes. Un résultat qui ne situe qu'un pays ou une région est traité comme introuvable.
- Clé lue dans **`GOOGLE_MAPS_API_KEY`**, secret de Secret Manager injecté par Terraform dans `my-api` ; jamais journalisée ni exposée au front. La clé est restreinte à l'API Geocoding.
- Local, tests et CI : sans clé, géocodeur **en mémoire** (position par code postal, enregistrée par les tests). Sur Cloud Run (`ENV` = `dev` ou `prod`) sans clé : **géocodage indisponible** (zone refusée en 503 `geocoding_unavailable`), sans empêcher l'API de démarrer.

### Positions en base
- Extension **PostGIS** dans le schéma `app` (migration `f11_technician_coverage`) ; positions en `geography(Point, 4326)`, index GiST ; lecture et écriture par `$queryRaw` paramétré.
- Zone d'un technicien : `technician_service_areas.location` + `radius_km` (1 à 200 km) + `department_codes`. Établissements : `establishments.location`, géocodée **sans bloquer la saisie** (adresse introuvable ou service indisponible : position vide, à reprendre plus tard).
- Département déduit du code postal (Corse : 2A / 2B) ; outre-mer refusé (`unsupported_territory`).
- Recherche des techniciens (F14) : fonction `app.find_technician_candidates` (`ST_DWithin`, `ST_Distance`), `SECURITY DEFINER`, qui ne renvoie que des identifiants et une distance.

### Reporté
- Fond de carte et autocomplétion d'adresse dans le front (Maps JavaScript / Places) : à décider avec les écrans. Fond de carte de la mini-carte du technicien : **OpenFreeMap + MapLibre GL**, ADR 0015 (2026-12-16 ; remplace le radar dessiné du 2026-12-15).
- Temps de trajet réel (F14, « arrivée estimée ») : Distance Matrix ou Routes API, à décider avec F14.
- Géocodage des établissements déjà créés avant F11 : à reprendre par une tâche quand F14 en aura besoin.

## Conséquences
- **À faire par un humain avant le déploiement de F11** (Terraform, `infra/`) : activer l'API `geocoding-backend.googleapis.com` ; créer une clé restreinte à cette API ; la ranger dans Secret Manager et l'exposer à `my-api` en variable `GOOGLE_MAPS_API_KEY`. Sans cela, l'API démarre mais refuse les zones (503).
- La migration crée l'extension `postgis` : l'utilisateur propriétaire `app` de Cloud SQL doit pouvoir la créer (comme `citext`). La CI utilise l'image `postgis/postgis:16-3.5`.
- Coût : facturation Google à la requête au-delà du crédit mensuel ; un géocodage par enregistrement de zone ou d'adresse d'établissement, négligeable au lancement. Les adresses sont transmises à Google : à mentionner dans la politique de confidentialité.
