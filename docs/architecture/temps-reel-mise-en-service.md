# Mise en service du temps réel (SSE, ADR 0027)

Interrupteur : `realtime_enabled`, dans `infra/envs/dev/main.tf` (à `true`) et `infra/envs/prod/main.tf` (à `false`). Il pose `REALTIME_ENABLED=true` sur `my-api` et `my-api-worker`. Sans lui, rien n'est publié et `GET /v1/me/events` répond 204 : le site garde ses relevés allégés. Le Terraform est appliqué par un humain.

## 1. L'alerte de lenteur de l'API change de mesure
Un flux dure 4 minutes. La métrique intégrée de Cloud Run ne distingue pas les routes : elle l'aurait compté comme une requête de 240 s, et l'alerte « Lenteur de l'API » aurait réveillé l'agent SRE sans panne. L'alerte et la courbe du tableau de bord lisent maintenant `api_request_latency`, tirée des journaux de requêtes sans la route `/v1/me/events` (`infra/modules/observability/log-metrics.tf`). Le nom de l'alerte et le seuil (`latency_p95_ms`) ne changent pas.

## 2. Appliquer en dev
1. Fusionner la PR et attendre la fin du déploiement (API, worker, front).
2. Dans `infra/envs/dev`, relire le plan. Attendu pour ce changement : **1 création** (`google_logging_metric.api_latency`) et **4 modifications** (`my_api`, `my_api_worker`, alerte `api_latency`, tableau de bord), aucune suppression ni recréation. Toute autre ligne vient d'autre chose : ne pas appliquer sans comprendre.
3. Appliquer. Si l'alerte échoue avec « Cannot find metric », la métrique vient d'être créée et n'est pas encore connue : attendre quelques minutes et appliquer de nouveau.

En prod, la métrique, l'alerte et le tableau de bord changeront aussi au prochain `apply` ; le temps réel y reste éteint.

## 3. Coût et capacité
- Une instance de `my-api` et une de `my-web-app` restent allumées tant qu'un onglet est **visible** (30 s de plus une fois caché). En dev aussi : fermer les onglets pour laisser les services redescendre à zéro.
- Chaque flux occupe une place de requête (80 par instance par défaut). La limite de 50 flux par instance en garde 30 pour le reste ; au-delà, les écrans restent aux relevés. Pour plus d'écrans : augmenter `max_instance_request_concurrency` des deux services et `REALTIME_MAX_STREAMS`, après un test de charge.

## 4. Vérifier
1. Ouvrir le suivi d'une demande (restaurateur) et la mission (technicien) sur deux navigateurs, envoyer un message : il s'affiche en une seconde environ.
2. Dans les outils du navigateur, `/bff/evenements` reste ouvert et reçoit `ready` puis `ping`. Un 204 : temps réel éteint, Redis absent ou instance pleine.
3. Journal de l'API : « Temps réel coupé, les écrans gardent leurs relevés » signale Redis injoignable. Rien n'est perdu, les écrans relisent.
4. **Contrôler la nouvelle mesure** : sur le tableau de bord, « Latence de l'API hors temps réel » doit montrer, au bout de quelques minutes d'usage, des valeurs plausibles (dizaines à centaines de ms). Courbe vide : la métrique ne lit pas les journaux, et l'alerte de lenteur ne préviendrait plus. La corriger avant de laisser allumé.

## Revenir en arrière
`realtime_enabled = false`, puis appliquer : les écrans reprennent leurs relevés, sans déploiement.
