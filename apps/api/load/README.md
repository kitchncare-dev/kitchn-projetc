# Tests de charge (k6)

Scripts lancés **à la main par un humain**, sur l'API locale ou l'API de **dev**. Jamais par la CI, jamais par un agent, jamais sur la prod (liste de cibles fermée dans `lib/config.js`). Procédure complète, avant, pendant et après le test : `docs/architecture/tests-de-charge.md`.

| Script | Ce qu'il simule | Durée |
|---|---|---|
| `polling.js` | Restaurateurs sur le suivi d'une demande, à la cadence du front selon sa phase : en recherche, état toutes les 4 s ; avec un technicien, état toutes les 10 s (et devis une fois le technicien arrivé), messagerie ouverte toutes les 5 s, pastille toutes les 15 s ; cloche toutes les 60 s. Techniciens sur l'accueil : propositions toutes les 30 s, carte et cloche toutes les 60 s. Option `K6_WRITE=1` : modification en boucle d'un brouillon, supprimé à la fin. | 8 min par défaut |
| `videos.js` | N vidéos envoyées en même temps (6 par défaut, 10 au plus) : attente dans la file de conversion (3 en parallèle, ADR 0026) et durée de conversion. **Dev seulement** (l'API locale garde les vidéos en mémoire). | jusqu'à 20 min |

Limites : les scripts appellent l'API directement, le BFF (`my-web-app`) n'est donc pas mesuré, ni les rendus complets de page (`router.refresh()`) ; tous les utilisateurs virtuels partagent un compte et une demande (la base sert les mêmes lignes, plus chaudes qu'en réalité).

Les intervalles sont ceux du front au 2026-12-22. S'ils changent (allègement des requêtes, temps réel), mettre ces scripts à jour.

## Installer k6
Binaire officiel : https://grafana.com/docs/k6/latest/set-up/install-k6/ (ou `go install go.k6.io/k6@v0.57.0`).

## Comptes et données
- Comptes **de test** seulement, en dev : un restaurateur (`K6_CUSTOMER_EMAIL`, `K6_CUSTOMER_PASSWORD`), un technicien facultatif (`K6_TECH_EMAIL`, `K6_TECH_PASSWORD`). Les mots de passe passent par l'environnement, jamais dans un fichier du dépôt ni dans une commande gardée dans l'historique du terminal (`read -s` ci-dessous).
- Une demande en cours du restaurateur (`K6_REQUEST_ID`, sinon la plus récente) ; avec un technicien affecté, la messagerie est relue aussi.
- Écritures : `K6_ESTABLISHMENT_ID` et `K6_EQUIPMENT_ID`, un équipement **sans demande en cours** (une seule demande ouverte par équipement).
- Vidéos : `K6_ESTABLISHMENT_ID` et `K6_EQUIPMENT_IDS` (séparés par des virgules), un équipement sans demande en cours par tranche de 3 vidéos (un brouillon porte 3 vidéos au plus).
- Chaque compte se connecte **une fois** au début (la connexion est limitée à 10 par minute), et un jeton dure 10 min : `polling.js` tient en 9 min au plus.

## Lancer

Essai court sur l'API locale :

Saisir le mot de passe sans l'afficher ni le garder dans l'historique (idem `K6_TECH_PASSWORD` pour le technicien) :

```bash
read -rs K6_CUSTOMER_PASSWORD && export K6_CUSTOMER_PASSWORD
```

```bash
K6_NO_USAGE_REPORT=true K6_CUSTOMER_EMAIL=client@example.com K6_RAMP=10s K6_PLATEAU=30s k6 run apps/api/load/polling.js
```

Dev, après avoir suivi la procédure (`docs/architecture/tests-de-charge.md`), dont la vérification de l'adresse de dev dans la console :

```bash
K6_NO_USAGE_REPORT=true K6_API_URL=https://my-api-300788231817.europe-west9.run.app K6_CONFIRM=dev K6_CUSTOMER_EMAIL=client@example.com K6_TECH_EMAIL=tech@example.com K6_USERS=20 K6_TECHS=10 k6 run apps/api/load/polling.js
```

| Variable | Défaut | Rôle |
|---|---|---|
| `K6_API_URL` | `http://localhost:3000` | API visée (locale ou dev) |
| `K6_CONFIRM` | | `dev` obligatoire pour une cible distante |
| `K6_USERS` / `K6_TECHS` | 20 / 10 | Écrans ouverts au palier (techniciens : seulement avec `K6_TECH_EMAIL`) |
| `K6_RAMP` / `K6_PLATEAU` | `1m` / `6m` | Montée (et descente) et palier |
| `K6_WRITE`, `K6_WRITE_PER_MIN` | non, 12 | Écritures (brouillon modifié) |
| `K6_VIDEOS`, `K6_VIDEO_FILE`, `K6_EQUIPMENT_IDS` | 6, aucun, aucun | Scénario vidéo (MP4 ou MOV de 45 s au plus) |

## Lire le résultat
- `http_req_duration{scenario:…}` p95 sous 800 ms (lecture) et 1,5 s (écriture) : seuils indicatifs pour dev (`db-f1-micro`, 3 instances, 5 connexions par instance). Un dépassement est à analyser, pas une panne.
- `http_req_failed` sous 1 %, `throttled` à 0. La première erreur de chaque route est affichée (méthode, code, gabarit de route ; jamais le corps).
- `video_ready_seconds` : temps entre la fin d'envoi et la vidéo prête (file + conversion) ; `video_upload_seconds` : durée du dépôt ; `videos_ready` : le test reste rouge tant que toutes les vidéos ne sont pas prêtes.

Essai réel le 2026-12-22, API locale, demande avec technicien affecté, 30 restaurateurs, 10 techniciens, 120 écritures par minute, palier d'une minute : 1 455 requêtes, 0 erreur, p95 de 30 ms (restaurateurs), 18 ms (techniciens) et 39 ms (écritures). Ce chiffre ne dit rien de dev (réseau, Cloud SQL, démarrages à froid) : c'est le test sur dev qui compte. `videos.js` n'a été vérifié en local que jusqu'à la session de dépôt (4 vidéos sur 2 brouillons, test rouge comme prévu) : le dépôt et la conversion n'ont jamais tourné de bout en bout.
