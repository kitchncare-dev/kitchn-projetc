# Pont Telegram → GitHub

Petit service Cloud Run (projet **dev** uniquement) qui permet de piloter les agents depuis Telegram.

```
Toi (Telegram) ──► bot ──► telegram-bridge (Cloud Run) ──► issue GitHub ──► label ai-dev ──► agent-dev
      ▲                                                                                        │
      └────────────── notifications (workflows GitHub Actions → API Telegram) ◄─────────────────┘
```

## Utilisation

| Tu envoies au bot | Ce qui se passe |
|---|---|
| Un message texte | Une issue est créée **sans label** (1re ligne = titre, le reste = description). Le bot répond avec « 🚀 Lancer l'agent » et « Voir sur GitHub ». |
| Clic sur « 🚀 Lancer l'agent » | Le label `ai-dev` est posé : le workflow `agent-dev` démarre. |
| `/r 42 ta réponse` | Ta réponse est ajoutée en commentaire de l'issue #42, avec un bouton « 🔁 Relancer l'agent ». |
| Une **réponse** (glisser vers la gauche) à une notification qui contient `#42` | Même chose que `/r 42`. |
| `/shutdown` | Demande confirmation, puis **éteint l'environnement dev** (voir « Interrupteur »). |
| `/start_all` | Rallume l'environnement dev (la base met 2 à 5 minutes). |
| `/etat` | Indique ce qui est allumé ou éteint. |
| `/aide` | Rappel des commandes. |
| *(automatique)* | **Diagnostics de l'agent SRE** (route `/sre/notify`) : diagnostic, action proposée, décision. Pour une action L2 (dev), boutons « ✅ Approuver » / « 🚫 Refuser » : le clic est transmis à l'agent, qui revérifie tout, exécute le workflow et répond par le résultat. |
| `/sre_on` | Après confirmation, désactive l'interrupteur de l'agent SRE : les actions que tu approuves peuvent s'exécuter. |
| `/sre_off` | Arrêt d'urgence de l'agent SRE : plus aucune action exécutée. |
| `/sre_rearmer` | Réarme le disjoncteur de l'agent SRE après des échecs. |
| `/valider` | Après confirmation, enregistre la configuration actuelle de `my-api` et `my-web-app` (accès public, nombre d'instances) comme **référence** : l'agent pourra proposer d'y revenir (runbook `restore_cloud_run_config`, toujours avec ton approbation). Refusé en mode maintenance. |
| `/sre_fin_maintenance` | Lève le mode maintenance de l'agent si `/start_all` n'a pas pu le faire. |
| *(automatique)* | **Mode maintenance** : `/shutdown` le pose sur l'agent SRE **avant** d'éteindre (alertes enregistrées, ni diagnostiquées ni relayées ici, aucune action) ; `/start_all` le lève quand tout est rallumé. Agent injoignable : l'arrêt continue, et les alertes sont relayées comme avant. |
| *(automatique)* | Les **alertes Cloud Monitoring** du dev arrivent ici (route `/alert`, ADR 0016) : « 🚨 Alerte » avec la consigne de la règle et le lien vers l'incident, puis « ✅ Résolue ». |

Tu reçois une notification au démarrage et à la fin de l'orchestrateur (PR, questions, échec, consommation), au verdict de la relecture IA, lors d'une republication (`agent-publish`) et à chaque déploiement en dev.

## Interrupteur de l'environnement dev (`/shutdown`, `/start_all`, `/etat`)

Pour ne rien laisser d'exposé (ni de facturé) quand tu ne travailles pas, par exemple la nuit.

| | Éteint (`/shutdown`) | Allumé (`/start_all`) |
|---|---|---|
| `my-api`, `my-web-app` | trafic **interne uniquement** : Internet reçoit une erreur, aucune instance ne démarre | accessibles |
| `my-api-worker` | 0 instance (déjà fermé à Internet) | 1 instance |
| Base Cloud SQL | **arrêtée** (seul le stockage est facturé) | démarrée (2 à 5 minutes) |
| Redis (Memorystore) | **supprimé** (il ne peut pas être arrêté) : le contenu des files est perdu, hormis ce que l'API a sauvegardé en base (ADR 0024). Acceptable en dev uniquement | recréé à l'identique (5 à 15 minutes), puis l'API et le worker sont raccordés au nouveau Redis |
| `telegram-bridge` | reste allumé (protégé par le jeton secret et ton identifiant) : c'est lui qui rallume | — |

- `/shutdown` ferme d'abord l'accès public, puis arrête le worker, la base, et supprime Redis. `/start_all` démarre la base, recrée Redis, puis (en arrière-plan, le bot te prévient à la fin) raccorde l'API et le worker au nouveau Redis, rallume le worker et rouvre l'accès. En cas d'échec partiel, le bot liste ce qui a réussi (✅) et échoué (⛔), avec l'erreur exacte de Google (elle nomme la permission refusée) : relance la commande, chaque étape reprend où elle s'est arrêtée.
- Redis neuf = nouvel hôte, nouveau mot de passe, nouveau certificat : le bridge ajoute une version au secret `redis-auth` (sans jamais afficher le mot de passe) et met à jour `REDIS_HOST`, `REDIS_PORT`, `REDIS_CA_CERT` de `my-api` et `my-api-worker` (nouvelle révision). Le prochain `terraform apply` relit la nouvelle instance et ne change rien d'autre qu'une version du secret au même contenu.
- Les services ne sont modifiés que sur le champ voulu (`updateMask`) : accès public seul, ou modèle de révision pour le worker et les variables Redis.
- Le nom avec tiret `/start-all` fonctionne aussi, mais Telegram ne le reconnaît pas comme commande (il ne sera pas cliquable) : préfère `/start_all`.
- Pendant l'arrêt, **un déploiement est refusé** (`deploy.yml` s'arrête avec la marche à suivre) : envoie `/start_all`, attends que `/etat` soit tout vert, puis relance le workflow. La tâche planifiée du matin (alertes des justificatifs, F12) ne tourne pas tant que le worker est éteint.
- Terraform ignore ces réglages (accès public, instances minimum du worker, activation de la base) : un `terraform apply` ne rallume ni n'éteint rien.
- Droits du bridge (`infra/modules/telegram-bridge`) : `run.developer` sur ces 3 services seulement, droit d'agir au nom de leurs comptes de service (exigé par Cloud Run), un rôle personnalisé limité à `cloudsql.instances.get` / `update`, un autre limité à la suppression / création / lecture de Redis (et de son mot de passe), l'ajout de versions au seul secret `redis-auth`, et la lecture des images du dépôt `app` (toute nouvelle révision, par exemple le worker remis à 1 instance, exige de pouvoir lire son image). Le bridge garde son CPU en permanence (`cpu_idle = false`) pour terminer le rallumage après avoir répondu.
- Facultatif : déclare les commandes à **@BotFather** (`/setcommands`) pour les voir dans le menu :
```
shutdown - Éteindre l'environnement dev
start_all - Rallumer l'environnement dev
etat - Voir ce qui est allumé
aide - Rappel des commandes
```

## Sécurité

- Seul **ton** identifiant Telegram est accepté ; les autres messages sont ignorés sans réponse.
- Telegram signe chaque appel avec un jeton secret (`telegram-webhook-secret`) : un appel sans ce jeton est refusé (403).
- Le jeton GitHub du bridge n'a que les droits **Issues** sur ce dépôt : il ne peut ni pousser du code ni fusionner.
- Pour l'interrupteur, le bridge peut modifier `my-api`, `my-web-app` et `my-api-worker` (dont leur image) et arrêter la base : la protection du webhook (jeton secret + identifiant du propriétaire) protège donc aussi l'environnement dev.
- Les secrets sont dans **Secret Manager** (projet dev), jamais dans le dépôt ni dans l'état Terraform. Exception : le mot de passe de la route `/alert` (`monitoring-alert-webhook-password`) est généré par Terraform, qui doit aussi le donner au canal de notification Cloud Monitoring.
- `/sre/notify` n'accepte qu'un jeton d'identité Google du compte de l'agent (`sre-agent-sa`, audience `telegram-bridge-sre`), vérifié par le point `tokeninfo` de Google ; vers l'agent, le bridge présente un jeton d'identité de son compte (seul autorisé à appeler `/approvals` et `/control`). Le bridge ne décide rien : l'agent revérifie chaque approbation.
- `/alert` n'accepte que l'authentification Basic `monitoring` + ce mot de passe (401 sinon, et toujours 401 si le secret manque) ; elle ne fait qu'envoyer un message au propriétaire.
- Ce dossier est réservé aux humains : les agents n'ont pas le droit de le modifier.
- Un message devient une consigne pour les agents : le résultat peut arriver en dev, **jamais en prod sans ton approbation**.

## Mise en service (une seule fois)

Les commandes `gcloud` se lancent dans **Cloud Shell** (console Google Cloud, icône `>_` en haut à droite), projet `kitchn-dev-515310`.

### 1. Créer le bot
1. Dans Telegram, ouvre une conversation avec **@BotFather**, envoie `/newbot`, choisis un nom puis un identifiant finissant par `bot`.
2. BotFather te donne un **jeton** (`123456789:AA…`). Ne le colle nulle part sauf dans la commande de l'étape 4.

### 2. Créer le jeton GitHub du bridge
GitHub → photo de profil → **Settings → Developer settings → Personal access tokens → Fine-grained tokens → Generate new token** :
- **Resource owner** : `kitchncare-dev` ; **Repository access** : *Only select repositories* → `kitchn-projetc` ;
- **Permissions → Repository** : **Issues : Read and write** (Metadata passe automatiquement en lecture). Rien d'autre ;
- **Expiration** : 1 an maximum (note la date pour le renouveler).

Si l'organisation exige une approbation des jetons, approuve-le dans les réglages de l'organisation.

### 3. Créer l'infrastructure (Terraform, à la main)
Dans Cloud Shell, depuis le dépôt à jour :
```bash
cd infra/envs/dev
terraform init
terraform plan
terraform apply
```
Le plan doit créer : le compte `sa-telegram-bridge`, 4 secrets, le service Cloud Run `telegram-bridge` (image provisoire) et le droit pour `sa-deploy-dev` de le déployer.

### 4. Enregistrer les secrets dans Secret Manager
```bash
read -s -p "Jeton du bot Telegram : " T && printf '%s' "$T" | gcloud secrets versions add telegram-bot-token --data-file=- && unset T; echo
read -s -p "Jeton GitHub (fine-grained) : " T && printf '%s' "$T" | gcloud secrets versions add telegram-bridge-github-token --data-file=- && unset T; echo
openssl rand -hex 32 | tr -d '\n' | gcloud secrets versions add telegram-webhook-secret --data-file=-
printf '0' | gcloud secrets versions add telegram-owner-id --data-file=-
```
`read -s` masque la saisie : le jeton n'apparaît ni à l'écran ni dans l'historique. L'identifiant du propriétaire vaut `0` pour l'instant (étape 6).

### 5. Déployer le bridge et brancher Telegram
1. GitHub → **Actions → deploy-bridge → Run workflow** (branche `dev`).
2. Dans Cloud Shell, déclare l'adresse du bridge à Telegram :
```bash
URL=$(gcloud run services describe telegram-bridge --region europe-west9 --format='value(status.url)')
TOKEN=$(gcloud secrets versions access latest --secret telegram-bot-token)
SECRET=$(gcloud secrets versions access latest --secret telegram-webhook-secret)
curl -s "https://api.telegram.org/bot${TOKEN}/setWebhook" \
  --data-urlencode "url=${URL}/webhook" \
  --data-urlencode "secret_token=${SECRET}" \
  --data-urlencode 'allowed_updates=["message","callback_query"]'
unset TOKEN SECRET
```
La réponse doit contenir `"ok":true`.

### 6. Déclarer ton identifiant Telegram
1. Envoie n'importe quel message à ton bot : il te répond « Ton identifiant Telegram est : 123456789 ».
2. Enregistre-le, puis relance **Actions → deploy-bridge → Run workflow** pour que le bridge le prenne en compte :
```bash
printf '123456789' | gcloud secrets versions add telegram-owner-id --data-file=-
```
À partir de là, le bot n'écoute plus que toi.

### 7. Activer les notifications
GitHub → **Settings → Secrets and variables → Actions → New repository secret** :
- `TELEGRAM_BOT_TOKEN` : le jeton du bot ;
- `TELEGRAM_CHAT_ID` : ton identifiant Telegram (étape 6).

Sans ces deux secrets, les workflows fonctionnent normalement, sans notification.

## Vérifier et dépanner

- Envoie `/aide` au bot : il doit répondre.
- Alertes : `infra/scripts/observability.sh test-telegram` envoie une fausse alerte de bout en bout (ADR 0016).
- Journaux : console Google Cloud → **Cloud Run → telegram-bridge → Journaux**.
- État du webhook (dernière erreur éventuelle de Telegram) :
```bash
TOKEN=$(gcloud secrets versions access latest --secret telegram-bot-token)
curl -s "https://api.telegram.org/bot${TOKEN}/getWebhookInfo"; unset TOKEN
```

## Développer

```bash
pip install -r ops/telegram-bridge/requirements.txt
python -m pytest ops/telegram-bridge -q
```
Le workflow `deploy-bridge` relance ces tests avant chaque déploiement (push sur `dev` qui touche ce dossier, ou lancement manuel).
