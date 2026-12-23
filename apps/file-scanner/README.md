# file-scanner : analyse antivirus des fichiers déposés

Décision : `docs/architecture/decisions/0028-antivirus-fichiers.md`. Service Cloud Run privé, appelé par `my-api-worker` ; aucune dépendance npm à l'exécution.

## Fonctionnement
- `POST /scan {"key": "org/…/…"}` : lit l'objet dans le bucket des fichiers, l'envoie à ClamAV (`clamd`, même conteneur), répond `{"status":"CLEAN"}` ou `{"status":"INFECTED","signature":"…"}`. Toute autre situation est une **erreur** (400 clé refusée, 404 objet absent, 503 analyse non aboutie), jamais « sain ».
- `GET /health` : `{"status":"OK"}`. Le port n'ouvre qu'une fois ClamAV prêt.
- Signatures : copiées du bucket au démarrage, puis vérifiées au plus une fois par heure, avant une analyse. Copie de plus de 48 h : journal `clamav_signatures_stale` (gravité ERROR).
- Même image avec `APP_PROCESS=signatures` : job planifié qui met à jour la copie du bucket avec `freshclam`.

| Variable | Service | Job |
|---|---|---|
| `FILES_BUCKET` | oui | non |
| `SIGNATURES_BUCKET` | oui | oui |
| `APP_PROCESS` | absente | `signatures` |

## Mise en service (humain)
À faire dans cet ordre, dev d'abord. Tant que l'étape 5 n'est pas faite, rien ne change pour les utilisateurs.

1. **Terraform** (`infra/modules/app`) :
   - bucket privé des signatures ;
   - deux comptes de service, sans accès à la base ni aux secrets : celui du service (`roles/storage.objectViewer` sur le bucket des fichiers et sur celui des signatures) et celui du job (`roles/storage.objectUser` sur celui des signatures) ;
   - service `file-scanner` : accès authentifié, 1 processeur, 4 Gio, 0 instance au moins et 1 au plus, 2 requêtes à la fois, délai de 180 s, sonde de démarrage TCP de 240 s au plus ;
   - job `file-scanner-signatures` : 1 processeur, 4 Gio, délai de 15 min, accès à Internet (`database.clamav.net`), lancé par Cloud Scheduler toutes les 6 h ;
   - `roles/run.invoker` sur `file-scanner` pour le compte de `my-api-worker`, et rien pour `allUsers`.
2. **`deploy.yml`** : construire `apps/file-scanner` et déployer l'image sur le service et le job. Le premier déploiement du service échoue si le bucket des signatures est vide : déployer le job d'abord.
3. **`ci.yml`** : lint, tests et construction de l'image (`docker build -t file-scanner apps/file-scanner`).
4. Lancer une fois le job, puis déployer le service et vérifier `file-scanner prêt en … s` dans ses journaux.
5. Poser `FILE_SCANNER_URL` (adresse https du service, sans chemin) sur `my-api` **et** `my-api-worker`. Les PDF déjà déposés sont alors cachés aux autres organisations jusqu'à leur analyse, faite par le premier balayage.
6. **Alertes** sur les journaux `file_scan_late`, `file_infected`, `clamav_signatures_stale` et sur l'échec du job.

Retour arrière : retirer `FILE_SCANNER_URL` des deux services. Un fichier déjà jugé infecté reste bloqué.

## Commandes
```bash
npm --prefix apps/file-scanner ci
npm --prefix apps/file-scanner run lint
npm --prefix apps/file-scanner run test
npm --prefix apps/file-scanner run build
```
