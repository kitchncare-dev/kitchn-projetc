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
Infrastructure : `infra/modules/app/file-scanner.tf` ; alertes : `infra/modules/observability/file-scanner.tf` ; déploiement : tâche `deploy-file-scanner` de `deploy.yml`. Dev d'abord, prod ensuite, dans cet ordre :

1. **Appliquer Terraform** avec `file_scanner_enabled = false` (valeur du dépôt). Le plan doit **ajouter** des ressources (comptes, bucket, service, job, planification en pause, droits) et ne rien détruire ni remplacer.
2. **Déployer l'image** : GitHub > Actions > deploy > Run workflow, cocher seulement l'antivirus. La tâche lance d'abord le job des signatures, puis déploie le service.
3. **Vérifier** les journaux de `file-scanner` : `file-scanner prêt en … s`, bien en dessous de 230 s (au-delà, il ne démarre pas).
4. **Activer** sans attendre : `file_scanner_enabled = true` dans `infra/envs/<env>/main.tf`, par une PR, puis appliquer. `my-api` et `my-api-worker` reçoivent `FILE_SCANNER_URL`, la mise à jour des signatures est planifiée (toutes les 6 h) et les alertes sont créées. Les PDF déjà déposés sont alors cachés aux autres organisations jusqu'à leur analyse par les premiers balayages.
5. **Essayer** : déposer un PDF ordinaire et vérifier qu'il devient visible pour une autre organisation en quelques minutes.

Si une alerte n'est pas créée au premier passage (« Cannot find metric »), la métrique vient de naître : réappliquer dix minutes plus tard.

Retour arrière : `file_scanner_enabled = false`, puis appliquer. Les PDF redeviennent visibles sans analyse ; un fichier déjà jugé infecté reste bloqué. À la réactivation, refaire l'étape 2 (signatures périmées).

## Commandes
```bash
npm --prefix apps/file-scanner ci
npm --prefix apps/file-scanner run lint
npm --prefix apps/file-scanner run test
npm --prefix apps/file-scanner run build
```
