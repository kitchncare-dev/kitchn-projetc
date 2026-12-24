# Procédures d'incident (fiches pour l'humain)

Ce que fait un humain quand une alerte arrive ou qu'un test de charge (`tests-de-charge.md`) révèle une limite. Ces fiches ne sont **pas** des runbooks de l'agent SRE : le catalogue de l'agent (ADR 0021) est fermé et ses actions passent par les règles et l'approbation sur Telegram. Ici, tout est fait à la main, dans la console Google Cloud ou par une PR.

Règles communes :
- D'abord **constater** (métriques, journaux), puis **stabiliser** (le geste le plus petit et réversible), puis **corriger** par une PR relue. Pas de changement de Terraform à la main dans la console sans le reporter dans `infra/` (sinon Terraform le défait au prochain `apply`).
- L'agent SRE a peut-être déjà proposé une action sur Telegram : la lire. Ne pas approuver une action qu'on n'a pas comprise. `/sre_off` coupe toute action de l'agent pendant qu'on intervient.
- Noter dans une issue : heure de début, symptômes, gestes faits, heure de fin, cause, suite à donner.

## 1. Lenteur de l'API (alerte « Lenteur de l'API », p95 > 2 s pendant 10 min)
**Constater**
- Cloud Run `my-api` : nombre d'instances (au plafond ?), processeur, latence par route (journaux de requêtes).
- Cloud SQL : processeur, connexions actives, attente des verrous.
- Journaux de `my-api` : `P2024` (attente d'une connexion du pool), délais dépassés.

**Stabiliser**
- Instances au plafond et base calme : relever le nombre maximal d'instances de `my-api`. Par l'agent : runbook `scale_cloud_run` (dans ses bornes, approbation sur Telegram). À la main : console Cloud Run, puis report dans `infra/envs/<env>/main.tf` (`max_instances`).
- Base au plafond (processeur ou connexions) : ajouter des instances aggraverait la situation (5 connexions de plus par instance). Voir la fiche 3.
- Une révision récente en cause (latence montée juste après un déploiement) : retour à la révision précédente (runbook `rollback_cloud_run` de l'agent, ou console Cloud Run, « Gérer le trafic »).

**Corriger** : requête lente à alléger (`performance-requetes.md`), index manquant (migration), relevé périodique du front trop fréquent (ADR 0027, proposée).

## 2. Erreurs serveur de l'API (alerte « Erreurs serveur », > 5 % de 5xx sur 5 min)
**Constater** : journaux de `my-api` à la sévérité `ERROR`, regroupés par message ; révision en service ; état de Cloud SQL et de Redis (`/etat` sur Telegram).

**Stabiliser**
- Erreurs apparues avec une nouvelle révision : retour arrière (fiche 1).
- Base injoignable (`P1001`) : la base est-elle arrêtée (`/shutdown` oublié, maintenance Google) ? `/start_all` la rallume.
- Configuration modifiée à la main (accès, instances) : restauration de la configuration de référence (runbook `restore_cloud_run_config` de l'agent, ou console).

**Corriger** : correctif par PR, avec un test qui reproduit l'erreur.

## 3. Connexions à la base saturées (alerte « Base : connexions presque épuisées », plus de 18 pendant 5 min)
Repères : chaque instance de l'API ouvre 5 connexions au plus (`database-config.ts`), le worker aussi ; dev en `db-f1-micro`, qui accepte peu de connexions. Total = 5 × (instances de l'API + instances du worker) + migrations.

**Constater** : Cloud SQL, connexions actives proches du maximum ; journaux de l'API avec `P2024` ou `too many connections`.

**Stabiliser**
- Ne pas monter le nombre d'instances de l'API : chaque instance prend 5 connexions de plus.
- Abaisser temporairement le maximum d'instances de `my-api` si une rafale de démarrages sature la base, le temps de la corriger. En dev, l'agent peut le proposer (`limit_cloud_run_instances`) ; le maximum est ensuite à remonter à la main.
- En dev, l'agent peut aussi proposer un palier supérieur (`cloud_sql_scale`) : la base redémarre ; reporter `db_tier` dans Terraform.

**Corriger** (décision humaine, `chantiers-techniques.md`, « Connexions ») : taille de machine supérieure (Cloud SQL, `db_tier`), taille du pool par instance, ou pooler de connexions ; à trancher avec les chiffres d'un test de charge.

## 4. Trop de requêtes (429)
La connexion, l'inscription et quelques routes publiques (adresses, contact) sont limitées par adresse IP (10 par minute par défaut pour l'authentification, `AUTH_RATE_LIMIT`).

**Constater** : les 429 viennent-ils d'une seule adresse (test de charge, robot) ou de nombreux utilisateurs derrière une même adresse (réseau d'entreprise) ?

**Stabiliser** : un test de charge mal réglé s'arrête (Ctrl+C) ; un robot se bloque par une règle d'accès en amont (décision humaine). Ne pas relever la limite pour « faire passer » sans en comprendre la cause.

## 5. File de conversion vidéo en retard (ADR 0026)
Repères : 3 conversions en parallèle au plus, job `my-api-video`, balayage par le worker `my-api-worker` toutes les 5 minutes ; une conversion de 45 s en 1080p prend de l'ordre d'une à deux minutes (à confirmer par `apps/api/load/videos.js`).

**Constater** : exécutions du job `my-api-video` (en cours, en échec, durée) ; vidéos `PENDING` ou `PROCESSING` depuis longtemps (côté interface : « vidéo en préparation » qui ne finit pas) ; worker en marche (`/etat`, alerte « Worker arrêté »).

**Stabiliser**
- Worker arrêté : le relancer (`/start_all`, ou en dev l'action `restart_cloud_run` proposée par l'agent) ; le balayage reprend les vidéos en attente.
- Job en échec répété (mémoire, délai) : lire ses journaux ; après trois tentatives, la vidéo passe en `FAILED` (affichée en échec dans l'interface).
- File longue mais saine : attendre ; relever le plafond de 3 est une décision (ADR 0026, coût), pas un geste d'urgence.

**Corriger** : taille ou délai du job (Terraform, `infra/modules/app/videos.tf`), plafond de conversions (ADR 0026 amendé), selon les mesures.

## 6. Antivirus en panne ou fichier infecté (ADR 0028)
Repères : service `file-scanner`, appelé par `my-api-worker` après chaque dépôt et toutes les 5 minutes ; job `file-scanner-signatures`. En panne, les PDF et les photos HEIC restent cachés aux autres organisations (« Analyse antivirus en cours ») ; le reste du site fonctionne.

**Constater** : journaux du worker `file_scan_failed`, `file_scan_late` (plus d'une heure d'attente), `file_infected` ; journaux de `file-scanner` (`scan_failed`, `clamav_signatures_stale`) ; dernière exécution du job.

**Stabiliser**
- Service qui ne démarre pas : bucket des signatures vide (lancer le job, ou en dev approuver `run_cloud_run_job` proposé par l'agent) ou mémoire insuffisante. Le balayage reprend seul les fichiers en attente.
- Un seul fichier en échec répété : trop gros une fois décompressé. Demander une autre version au déposant.
- Panne longue : `file_scanner_enabled = false` (Terraform) rouvre les fichiers **sans analyse**. C'est une décision du propriétaire, pas un geste d'urgence.

**Fichier infecté** : il est déjà bloqué pour tous et le déposant est prévenu. Lire la trace `file.infected` du journal d'audit ; plusieurs fichiers d'un même compte : le suspendre.
