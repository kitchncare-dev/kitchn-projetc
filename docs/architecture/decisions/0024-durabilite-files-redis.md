# ADR 0024 : durabilité des files de tâches (Redis, BullMQ)

- **Date** : 2026-12-19
- **Statut** : **proposé**, à valider par le propriétaire. Rien n'est en place. La partie code concerne `apps/api` ; la partie Terraform (`infra/`) est réservée à un humain.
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
**a. Planifications qui se réparent seules.**
- Chaque processeur réapplique ses `upsertJobScheduler` (opération idempotente) :
  - à chaque (re)connexion à Redis, sur l'événement `ready` ;
  - puis toutes les 5 minutes.
- Une remise à zéro de Redis ne coupe plus les balayages que quelques minutes.
- Test : vider Redis en local (ou en e2e avec un Redis de test), vérifier que les planifications reviennent.

**b. Battement de cœur des balayages.**
- Chaque balayage terminé écrit un journal structuré (`sweep_completed`, nom de la file) : une métrique fondée sur les journaux.
- Une alerte (ADR 0016) se déclenche si un balayage est absent depuis plus de 10 minutes : prévenir l'humain, puis, plus tard, le runbook « redémarrer le worker » de l'agent SRE.

**c. Boîte d'envoi des e-mails en base (outbox).**
- Nouvelle table `app.outbound_emails` :
  - colonnes : `id`, `category`, `recipient`, `payload`, `status` (`pending`, `sent`, `failed`), `attempts`, `next_attempt_at`, `sent_at`, `created_at` ;
  - droits `SELECT, INSERT, UPDATE` pour `app_runtime` ;
  - pas de RLS par organisation : table technique, lue seulement par le worker.
- `MailQueue.enqueue` écrit d'abord la ligne en base, dans la même transaction que l'action qui la motive quand c'est possible. La tâche BullMQ ne porte que l'`id`, avec `jobId = id` pour éviter les doublons.
- Le worker envoie, puis passe la ligne à `sent`.
- Un balayage remet en file les lignes `pending` dont `next_attempt_at` est dépassé de plus de 5 minutes. Après une perte de Redis, les e-mails partent donc en retard, mais ils partent.
- Le contenu porte des liens à jeton (vérification, réinitialisation) :
  - `payload` est **chiffré** avec une clé de l'application (comme la clé du second facteur) ;
  - il est **effacé dès l'envoi** ; les lignes envoyées sont purgées après 7 jours.
- Garantie « au moins une fois » : un plantage entre l'envoi et la mise à jour peut envoyer l'e-mail deux fois. Ce doublon rare est accepté.

### 2. Infrastructure (Terraform, travail humain)
- **Instantanés RDB** sur l'instance (`persistence_config`, mode `RDB`, période d'une heure), en dev et en prod. À ma connaissance, Memorystore for Redis le propose aux niveaux BASIC et STANDARD ; à vérifier dans la documentation et la tarification avant de l'appliquer. Limites :
  - au redémarrage, on retrouve l'état du dernier instantané, avec jusqu'à une heure de perte ;
  - c'est pourquoi la couche 1 reste nécessaire.
- **Prod, au lancement : niveau STANDARD_HA**. Il ajoute une réplique dans une autre zone, avec bascule automatique : une maintenance ou la perte d'une zone ne vident plus les files. Il coûte environ le double du BASIC (tarif à confirmer). Dev reste en BASIC avec RDB.
- **Non retenus** :
  - persistance AOF (journal de chaque écriture) : propre à Memorystore for Valkey ou au mode Cluster, une migration plus lourde pour un gain faible, une fois la couche 1 en place ;
  - Redis hébergé par nos soins : plus d'entretien, contraire à l'objectif de robustesse.

### 3. Supervision
- Alerte sur les erreurs de connexion du worker à Redis (journaux), en plus de l'alerte mémoire existante.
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
