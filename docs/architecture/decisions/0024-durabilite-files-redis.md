# ADR 0024 : durabilité des files de tâches (Redis, BullMQ)

- **Date** : 2026-12-19
- **Statut** : **accepté** (2026-12-19, « ajoute la persistance côté Redis »). Couches 1a, 1b et 2 (instantanés) écrites ; couche 1c (boîte d'envoi) écrite dans une branche séparée, car elle porte une migration ; STANDARD_HA en prod au lancement. Le Terraform reste appliqué par un humain.
- **ADR liés** : 0010 (notifications, Redis et BullMQ), 0016 (supervision et alertes), 0023 (staging temporaire).

## Contexte

### Ce que Redis contient aujourd'hui
Memorystore for Redis 7.2, niveau **BASIC** (1 Go, une zone, ni réplique ni persistance), `noeviction` (`infra/modules/app/notifications.tf`). Cinq files BullMQ (`apps/api/src/core/queue/redis-config.ts`) :

| File | Contenu | Où est l'état métier |
|---|---|---|
| `mail` | chaque e-mail à envoyer, avec 5 essais espacés | **seulement dans Redis** |
| `quotes` | planification : balayage des délais des devis (15 min, 48 h) | PostgreSQL |
| `dispatch` | planifications : vagues de diffusion, surveillance de l'arrivée, purge des positions | PostgreSQL |
| `interventions` | planification : relance du technicien toutes les 3 h | PostgreSQL |
| `maintenance` | planifications : alertes des justificatifs, purge des notifications | PostgreSQL |

### Que perd-on si Redis redémarre vide ?
Un redémarrage vide arrive sur une panne, et, à ma connaissance, aussi lors d'une **maintenance** de Google au niveau BASIC.

- **Les délais et vagues métier ne sont pas perdus.** Les balayages relisent l'état en base (échéances, vagues, relances) à chaque passage : un retard, pas une perte. C'est le bon choix de conception, à garder.
- **Les e-mails en attente ou en nouvel essai sont perdus.**
  - La notification dans l'application reste en base, mais l'e-mail qui l'accompagne ne part pas.
  - Les liens de vérification d'adresse et de réinitialisation du mot de passe sont perdus aussi : la personne doit redemander un lien.
- **Les planifications disparaissent, et c'est le plus grave.** Elles ne sont créées qu'au démarrage du worker (`upsertJobScheduler` dans `onModuleInit`). Si Redis repart vide alors que le worker tourne toujours :
  - **plus aucun balayage ne s'exécute** jusqu'au prochain redémarrage du worker ;
  - les délais des devis ne sont plus appliqués, les vagues de diffusion se figent, les relances s'arrêtent ;
  - **aucune alerte ne le signale** (`04-supervision-alertes` : « une file bloquée ne déclenche rien »).
- L'historique des tâches en échec est perdu (diagnostic seulement).

## Décision proposée
Trois couches, de la moins chère à la plus chère. La première suffit à supprimer la perte silencieuse.

### 1. Code de l'API (prioritaire, sans coût d'infrastructure)
**a. Planifications qui se réparent seules.** *(fait : `apps/api/src/core/queue/scheduler-guard.ts`, utilisé par les quatre processeurs)*
- Au démarrage, chaque processeur crée ou met à jour ses planifications (`upsertJobScheduler`), comme avant.
- Puis, **toutes les 5 minutes**, il recrée **seulement celles qui manquent** (`getJobScheduler`) et journalise `scheduler_restored`.
  - Une planification présente n'est jamais réécrite : son prochain passage ne bouge pas.
  - Pas de déclenchement sur la reconnexion : BullMQ 6 n'expose plus le client Redis, et un `FLUSHALL` ne coupe pas la connexion ; seule la vérification périodique le voit.
- Une remise à zéro de Redis ne coupe plus les balayages que 5 minutes au plus.
- Tests : unitaires (file factice) ; vérifié à la main sur un Redis local : après `FLUSHALL`, les planifications reviennent et une tâche est remise en attente.

**b. Battement de cœur des balayages.** *(fait)*
- Chaque tâche périodique réussie écrit `sweep_completed queue=<file> job=<tâche>` (journal texte, comme le reste de l'API).
- Métrique `worker_sweeps_completed` (étiquette `job`) et alerte « Balayages du worker arrêtés » (`infra/modules/observability/queues.tf`) : aucun balayage d'une minute (`quotes-sweep`, `dispatch-sweep`, `arrival-watch`) depuis 10 minutes. Les tâches quotidiennes ne sont pas surveillées ainsi.
- L'alerte part aussi quand Redis est injoignable ou le worker bloqué. Elle se coupe avec `enable_sweep_heartbeat_alert = false` (environnement en veille). Plus tard : runbook « redémarrer le worker » de l'agent SRE.

**c. Boîte d'envoi des e-mails en base (outbox).** *(fait : `apps/api/src/modules/mail/`, migration `mail_outbox` ; détails ci-dessous mis à jour)*
- Nouvelle table `app.outbound_emails` :
  - colonnes : `id`, `category`, `payload` (le destinataire est **dans** le contenu chiffré, pas en clair), `status` (`PENDING`, `SENT`, `FAILED`), `attempts`, `next_attempt_at`, `sent_at`, `last_error`, `created_at`, `updated_at` ;
  - droits `SELECT, INSERT, UPDATE` pour `app_runtime` ;
  - pas de RLS par organisation : table technique, lue seulement par le worker.
- `MailQueue.enqueue` écrit d'abord la ligne en base, puis dépose une tâche qui ne porte que l'`id` (`jobId = id`). Si Redis est injoignable à ce moment, la requête réussit quand même : la ligne attend le balayage.
  - **Suite possible** : écrire la ligne dans la même transaction que l'action qui la motive (aujourd'hui, une écriture séparée juste après).
- Le worker envoie, puis passe la ligne à `sent`.
- Le worker note chaque essai : prochain essai attendu (`next_attempt_at`, au rythme de BullMQ), échec définitif (refus du fournisseur, 8 essais, ou contenu illisible).
- Un balayage (`mail-outbox-sweep`, file `maintenance`, toutes les 5 minutes) remet en file les lignes `PENDING` dont `next_attempt_at` est dépassé de plus de 5 minutes, toujours avec `jobId = id` : si la tâche est encore dans Redis (en attente, retardée, en cours), l'e-mail n'est pas remis en file, pour ne pas l'envoyer deux fois ; une tâche en échec gardée dans Redis est retirée d'abord. Le worker ignore aussi une ligne déjà envoyée.
- Vérifié à la main : worker construit, lancé sur un Redis et un PostgreSQL locaux, avec une ligne en attente sans tâche (perdue par Redis) ; au démarrage, le balayage la remet en file et l'e-mail passe à `SENT`, contenu effacé. Après une perte de Redis, les e-mails partent donc en retard, mais ils partent.
- Les tâches déposées avant la boîte d'envoi (e-mail complet dans Redis) restent lues par le worker. Pendant un déploiement, l'API passe avant le worker : l'ancien worker peut rater une tâche du nouveau format ; le balayage la reprend 5 minutes plus tard.
- Le contenu porte des liens à jeton (vérification, réinitialisation) :
  - `payload` est **chiffré** avec une clé dédiée (secret `mail-outbox-key`, variable `MAIL_OUTBOX_KEY`, lue par l'API et le worker) ;
  - il est **effacé dès l'envoi ou l'échec définitif** (contrôle en base) ; les lignes terminées sont effacées après 7 jours par `app.purge_outbound_emails()` (`app_runtime` n'a pas `DELETE`).
- **Ordre de mise en service** : appliquer Terraform (secret et variable) **avant** de déployer ce code, sinon l'API et le worker refusent de démarrer.
- Garantie « au moins une fois » : un plantage entre l'envoi et la mise à jour peut envoyer l'e-mail deux fois. Ce doublon rare est accepté.

### 2. Infrastructure (Terraform, travail humain)
- **Instantanés RDB** sur l'instance (`persistence_config`, mode `RDB`, période d'une heure), en dev et en prod. *(Terraform écrit : variable `redis_rdb_snapshot_period`, `ONE_HOUR` par défaut. Le schéma du fournisseur ne marque pas ce bloc « ForceNew » : vérifier « update in-place » dans le plan avant d'appliquer.)* À ma connaissance, Memorystore for Redis le propose aux niveaux BASIC et STANDARD ; à vérifier dans la documentation et la tarification avant de l'appliquer. Limites :
  - au redémarrage, on retrouve l'état du dernier instantané, avec jusqu'à une heure de perte ;
  - c'est pourquoi la couche 1 reste nécessaire.
- **Prod, au lancement : niveau STANDARD_HA**. Il ajoute une réplique dans une autre zone, avec bascule automatique : une maintenance ou la perte d'une zone ne vident plus les files. Il coûte environ le double du BASIC (tarif à confirmer). Dev reste en BASIC avec RDB.
- **Non retenus** :
  - persistance AOF (journal de chaque écriture) : propre à Memorystore for Valkey ou au mode Cluster, une migration plus lourde pour un gain faible, une fois la couche 1 en place ;
  - Redis hébergé par nos soins : plus d'entretien, contraire à l'objectif de robustesse.

### 3. Supervision
- L'alerte de battement (1b) couvre aussi un Redis injoignable : les balayages s'arrêtent. Une alerte dédiée aux erreurs de connexion reste possible si le battement ne suffit pas.
- La carte `04-supervision-alertes` et l'ADR 0016 seront mises à jour quand les alertes existeront.

## Ordre de mise en œuvre
1. Couches 1a et 1b : une petite PR dans `apps/api`, avec des tests.
2. Instantanés RDB : quelques lignes de Terraform (humain).
3. Couche 1c, la boîte d'envoi : une migration et une PR dédiée ; la relecture humaine de la migration s'applique.
4. STANDARD_HA en prod, un peu avant le lancement.

## Conséquences
- Une perte de Redis ne fait plus perdre ni e-mail ni planification : seulement du retard, et une alerte prévient.
- Une table de plus, et un balayage de plus dans le worker.
- Coût de l'infrastructure : les instantanés sont peu chers ; le niveau HA double à peu près le coût de Redis en prod.
