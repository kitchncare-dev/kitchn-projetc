# 0010 : Notifications, e-mails par SendGrid, files Redis + BullMQ et worker séparé

- **Date** : 2026-12-03
- **Statut** : acceptée (choix du propriétaire le 2026-12-03 : SendGrid ; Redis + BullMQ dès F12 ; service `my-api-worker`). **Envoi réel des e-mails en attente du domaine** (voir « En attente du domaine »).
- **Précise** : `0003-stack-marketplace.md` (lignes « Redis », « Workers BullMQ », « Email / SMS / push »)

## Contexte
F12 apporte le centre de notifications interne et les premiers e-mails : réinitialisation du mot de passe et vérification de l'adresse (F02), alertes d'expiration des justificatifs des techniciens (F10, R20). Les fonctionnalités F13 à F17 enverront ensuite beaucoup de notifications, avec relances et délais.
Contraintes : un fournisseur n'est jamais choisi par un agent ; aucune clé dans le dépôt ; Cloud Run peut couper le CPU hors requête ; l'envoi ne doit pas ralentir ni faire échouer une requête de l'API.

## Décision

### E-mails : SendGrid
- **SendGrid**, API REST v3 (`POST https://api.sendgrid.com/v3/mail/send`) appelée avec `fetch` (pas de SDK) depuis `apps/api/src/modules/mail/`. Suivi des clics et des ouvertures **désactivé** (les liens portent des jetons).
- Clé lue dans **`SENDGRID_API_KEY`** (Secret Manager, worker uniquement) ; expéditeur `MAIL_FROM` (adresse vérifiée dans SendGrid) et `MAIL_FROM_NAME` (défaut « Kitchn ») ; liens vers le front construits avec `WEB_APP_URL`.
- Erreurs : 429, 5xx et erreurs réseau sont retentées ; les autres refus (400, 401, 403…) sont définitifs. Les journaux ne contiennent ni adresse ni contenu (un e-mail peut porter un jeton).
- Modèles en français, texte brut + HTML sobre, dans `mail-templates.ts` (pas de modèles dynamiques SendGrid pour l'instant ; F24 prévoit des modèles administrables).

### En attente du domaine (décision du propriétaire, 2026-12-03)
Le domaine d'expédition n'est pas encore acheté : SendGrid ne peut pas être configuré.
- Sur `dev` : Redis, le worker, la file `mail`, la tâche planifiée et le centre de notifications sont déployés ; **aucune variable Terraform à fournir**.
- Sur Cloud Run, **sans `SENDGRID_API_KEY`, l'envoi est désactivé** : le worker abandonne chaque e-mail et le signale dans les journaux (catégorie seulement) ; `MAIL_FROM` n'est exigé qu'avec une clé. Conséquence : en attendant, les liens de réinitialisation du mot de passe et de vérification d'adresse ne parviennent pas aux utilisateurs.
- Tout ce qui dépend du domaine et de SendGrid (secret `sendgrid-api-key`, variables `sendgrid_api_key` et `mail_from`, clé et expéditeur exigés par le worker) est sur la branche temporaire **`claude/f12-sendgrid-domaine`**, à fusionner une fois le domaine obtenu.

### Files : Redis (Memorystore) + BullMQ
- **Memorystore for Redis** (niveau BASIC, 1 Go, Redis 7.2) dans le VPC de `0005` (accès aux services privés), **mot de passe AUTH** et **TLS** (`REDIS_HOST`, `REDIS_PORT`, `REDIS_AUTH`, `REDIS_CA_CERT`), politique `noeviction` exigée par BullMQ.
- File **`mail`** : l'API y dépose les e-mails ; 8 tentatives, attente exponentielle à partir de 30 s ; travaux terminés supprimés, échecs gardés 24 h.
- File **`maintenance`** : tâches planifiées par le **planificateur de BullMQ** (`upsertJobScheduler`, idempotent, une seule exécution même avec plusieurs instances) : alertes des justificatifs chaque jour à **7 h (heure de Paris)**. Pas de Cloud Scheduler ni de route interne à protéger.
- Sans `REDIS_HOST` (local, tests, CI) : envoi **sur place**, par le distributeur **en mémoire** (aucun e-mail réel). Sur Cloud Run (`ENV` = `dev` ou `prod`), `REDIS_HOST`, `MAIL_FROM` et `WEB_APP_URL` sont obligatoires (l'API refuse de démarrer sans eux), et `SENDGRID_API_KEY` l'est pour le worker.

### Worker : service Cloud Run `my-api-worker`
- **Même image** que l'API, lancée avec la variable `APP_PROCESS=worker` (`src/main.ts` démarre alors `src/worker.ts`, `WorkerModule` ; pas de commande dédiée : l'image provisoire de Terraform ne la connaît pas) : contexte Nest **sans route HTTP métier** (seul un serveur minimal répond à `/health`), CPU **toujours alloué**, **une instance** (min = max = 1), entrée **interne uniquement**, même compte de service `sa-app-runtime` et même accès à la base que l'API.
- Déployé par `deploy.yml` juste après l'API (même image, retour arrière avec elle).

### Notifications internes
- Table `notifications` (une ligne par destinataire), **RLS** : chacun ne lit et n'écrit que les siennes ; l'écriture se fait dans le contexte RLS du destinataire (`NotificationsService.notify`).
- `dedupe_key` unique par destinataire : une même alerte n'est jamais créée ni envoyée deux fois (tâche rejouée, plusieurs instances).
- Les échéances des justificatifs de tous les techniciens sont lues par la fonction `app.technician_document_deadlines()` (`SECURITY DEFINER`, exécutable par `app_runtime` seulement), sans ouvrir de lecture inter-organisations.

### Reporté
- Préférences par canal (`/v1/me/notification-preferences`), SMS et push : avec F13-F14 (fournisseurs à décider par ADR).
- E-mail d'invitation à une organisation (F04) : à brancher sur le même module.
- Temps réel (SSE, diffusion par Redis, ADR 0027) : F14.
- Table `outbox_events` : quand un événement métier devra déclencher une notification dans la même transaction.

## Conséquences
- **À faire par un humain avant le déploiement de F12** : `terraform apply` dans `infra/envs/<env>` (API Redis, instance Memorystore, secret `redis-auth`, variables de `my-api`, service `my-api-worker`), puis fusionner : `deploy.yml` échoue clairement si `my-api-worker` n'existe pas.
- **Une fois le domaine obtenu** : créer le compte SendGrid, authentifier le domaine, créer une clé limitée à « Mail Send », fusionner la branche `claude/f12-sendgrid-domaine`, puis `terraform apply` avec `TF_VAR_sendgrid_api_key` et `TF_VAR_mail_from` (jamais commités).
- Coût permanent : Memorystore BASIC 1 Go et une instance Cloud Run toujours active (CPU alloué), par environnement.
- Les adresses e-mail et le contenu des messages sont transmis à SendGrid : à mentionner dans la politique de confidentialité.
- Le mot de passe Redis et la clé SendGrid figurent dans l'état Terraform, comme les autres secrets.
- Dépendances npm ajoutées : `bullmq` (files, planificateur) et `ioredis` (client Redis, dépendance requise par BullMQ).
