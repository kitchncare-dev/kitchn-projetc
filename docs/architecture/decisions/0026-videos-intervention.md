# 0026 : Vidéos des demandes et de la messagerie

- **Date** : 2026-12-21
- **Statut** : acceptée le 2026-12-22 par le propriétaire, avec l'amendement « 3 conversions en même temps au plus » (section 2).
  - Décidé par le propriétaire le 2026-12-21 : vidéos de 45 secondes au plus, en 1080p, à la meilleure qualité possible.
  - Où : dans « Nouvelle demande » et dans la messagerie, pas dans le compte rendu.
  - Comment : conversion par un Cloud Run Job avec ffmpeg, et mise à jour de son image dans `deploy.yml` (autorisée).
  - Validés le 2026-12-22 avec l'ADR : le bucket des sources et la taille maximale d'une source (500 Mo).
- **Précise** :
  - `0008-stockage-fichiers-cloud-storage.md` (bucket des fichiers) ;
  - `0025-retention-medias-intervention.md` (les vidéos sont des médias d'intervention) ;
  - `0010-notifications-file-redis.md` (worker).

## Contexte

Une vidéo montre mieux qu'une photo un bruit, une fuite ou un code d'erreur qui clignote : le technicien prépare mieux son intervention. Le téléphone produit cependant des fichiers difficiles à exploiter tels quels :

- **Lourds.** 45 secondes font de 60 à 300 Mo selon le téléphone et la définition, 4K comprise.
- **Hétérogènes.** Formats HEVC, H.264, HDR (10 bits, HLG) ou VP9 (Android, WebM).
- **Pas tous lisibles partout.** Le HEVC ne se lit pas dans Chrome sur ordinateur.

Les contraintes existantes :

- **Taille des requêtes.** Cloud Run limite une requête HTTP/1 à 32 Mio : une vidéo ne peut passer ni par le BFF ni par l'API. Le dépôt actuel (multipart, 10 Mo) ne convient pas.
- **Taille des réponses.** Le relais du BFF (`relayStoredFile`) ignore `Range` et serait lui aussi limité à 32 Mio ; or la lecture d'une vidéo (Safari en particulier) demande des réponses partielles (206).
- **Messages en ajout seul.** `service_request_messages` n'est jamais modifié (trace des litiges) : l'état de la conversion ne peut pas y vivre.
- **Pas de modification des fichiers.** `app_runtime` n'a que `SELECT, INSERT` sur `files`.

## Décision

### 1. Dépôt direct, depuis le navigateur, dans un bucket des sources

Bucket `<projet>-uploads`, distinct de celui des fichiers :

- privé, accès uniforme ;
- **sans** suppression réversible : une source n'a pas besoin de filet, et 300 Mo gardés 30 jours coûtent pour rien ;
- cycle de vie : tout objet est effacé au bout de 2 jours (sources converties ou abandonnées) ;
- CORS limité à l'adresse du site (`web_app_url`).

Le dépôt se fait en trois temps :

1. **Préparation.** `POST …/videos` : l'API contrôle les droits, la place restante et la taille annoncée (500 Mo au plus). Elle crée la fiche `files` (statut `UPLOADING`, type `video/mp4`, clé finale `ephemeral/org/<organisation>/<uuid>`). Elle ouvre une **session de dépôt reprenable** Cloud Storage, avec l'origine du site et la taille annoncée, et renvoie l'adresse de la session.
   - Cette adresse vaut autorisation d'écrire cet objet seulement, pendant 7 jours au plus.
   - Elle n'est jamais journalisée.
2. **Envoi.** Le navigateur envoie le fichier directement à cette adresse, avec la progression, et reprend après une coupure.
3. **Fin d'envoi.** `POST …/videos/{id}/complete` : l'API vérifie que l'objet existe et que sa taille réelle respecte la limite. Elle passe la fiche à `PENDING`, crée la pièce jointe (demande en brouillon) ou le message, puis demande la conversion.

### 2. Conversion par un Cloud Run Job, sans argument

- **Le job.** `my-api-video` utilise la même image que l'API, lancée avec `APP_PROCESS=video`, et le compte `sa-app-runtime`. Ressources : 4 processeurs, 8 Gio de mémoire (le disque `/tmp` est en mémoire), 15 minutes au plus.
- **Fonctionnement.** Une exécution **prend elle-même** les vidéos en attente (`FOR UPDATE SKIP LOCKED`, bail de 20 minutes), les convertit une à une, puis s'arrête.
  - Aucun argument n'est passé : il suffit du droit de lancer le job, sans celui d'en modifier les paramètres.
  - Plusieurs exécutions simultanées ne se gênent pas.
- **Au plus 3 conversions en même temps** (amendement du 2026-12-22), toutes exécutions confondues, pour maîtriser le coût et les quotas lors d'un pic.
  - Contrôle dans la base, au moment de la prise (`app.video_claim(bail, 3)`, un verrou sérialise les prises) : une exécution lancée alors que 3 conversions sont en cours s'arrête aussitôt, sans rien prendre.
  - La vidéo attend dans la file : une exécution en cours la prend en finissant la sienne (elle enchaîne jusqu'à épuisement), sinon le balayage relance le job. L'attente dépend de la longueur de la file : les vidéos passent par trois, et une conversion de 45 s en 1080p prend de l'ordre d'une à deux minutes (estimation, à mesurer avec les tests de charge).
  - Compte comme « en cours » une vidéo `PROCESSING` dont le bail court encore : une erreur passagère garde sa place pendant ses 2 minutes d'attente, une exécution arrêtée brutalement la garde jusqu'à la fin de son bail (20 minutes au plus).
  - **Pas de report aux heures creuses** : la conversion tourne sur des machines à part (elle ne ralentit ni l'API, ni le worker, ni la messagerie), Cloud Run coûte le même prix à toute heure, et une panne urgente a besoin de sa vidéo tout de suite. Les traitements sans urgence (purge des médias, sauvegardes) restent la nuit.
- **Lancement.** La fin d'envoi lance directement une exécution : l'API appelle l'API Cloud Run (`jobs.run`, rôle `roles/run.jobsExecutor` sur ce seul job). Un échec du lancement est journalisé, sans erreur pour la personne : le balayage rattrape.
- **Balayage.** Toutes les 5 minutes, le worker relance le job s'il reste une vidéo `PENDING` depuis plus de 2 minutes, ou `PROCESSING` dont le bail a expiré : autant d'exécutions que de vidéos en souffrance, 3 au plus.
- **Échec.** Une source illisible (ffmpeg ou ffprobe sortent en erreur : pas de piste vidéo, format déguisé) passe tout de suite en `FAILED`. Une erreur du job lui-même (programme absent, délai, mémoire, stockage) est passagère : la vidéo reste `PROCESSING` avec un bail de 2 minutes, puis est reprise (le balayage relance le job).
- **Abandon.** Après 3 tentatives, la vidéo passe en `FAILED`.
- **Accès à la base.** Le job n'a pas d'utilisateur : il passe par des fonctions `SECURITY DEFINER` (`app.video_claim`, `app.video_ready`, `app.video_failed`), comme la rétention (ADR 0025).
- **Fin d'envoi.** Elle passe par `app.video_upload_received`, qui vérifie l'auteur. `app_runtime` ne reçoit toujours aucun droit `UPDATE` sur `files`.

### 3. Paramètres ffmpeg (meilleure qualité, lisible partout)

**Entrée** (fichier non fiable) :

- La signature du fichier est vérifiée : `ftyp` (MP4/MOV) ou EBML (WebM/Matroska). Le démultiplexeur est **imposé** (`-f mov` ou `-f matroska`).
- Avec `-protocol_whitelist file`, une liste de lecture déguisée ne peut lire ni un fichier local ni une adresse.
- Une source sans piste vidéo, ou illisible, passe en `FAILED`.

**Vidéo** :

- H.264 High, `yuv420p`, CRF 18, préréglage `slow`.
- Débit plafonné : 16 Mbit/s en pointe, ce qui borne une vidéo de 45 s à environ 90 Mo.
- Cadrage : **dans 1920×1080 ou 1080×1920**, sans jamais agrandir, dimensions paires, 60 images par seconde au plus.

**Couleurs** :

- Une vidéo HDR (HLG ou PQ) est convertie en SDR (`zscale` + `tonemap`) ; sinon les couleurs seraient délavées.
- La rotation du téléphone est appliquée.

**Son** : AAC 160 kbit/s s'il y en a un. Une vidéo sans son reste valable.

**Durée** :

- 45 secondes au plus. Une vidéo plus longue est réduite à ses 45 premières secondes **avant l'envoi**, par le navigateur ou l'application iPhone, sans réencodage, et la personne en est prévenue (décision du propriétaire du 2026-12-28 ; avant, elle était refusée).
- Le job coupe à 45 s (`-t 45`) par sécurité : une demande déjà envoyée ne se retrouve jamais avec une vidéo morte.

**Sortie** :

- `+faststart` : la lecture commence avant la fin du téléchargement.
- `-map_metadata -1` : position GPS et appareil retirés.
- Une image d'aperçu JPEG (côté le plus long 1280 px), prise à 1 s, est déposée à côté de la vidéo (`<clé>.poster.jpg`). Les vignettes n'ont plus à charger la vidéo.

Le résultat est déposé dans le bucket des fichiers. La fiche passe en `READY` avec sa taille, son empreinte, sa durée et ses dimensions.

### 4. Lecture

- **La vidéo.** La route BFF répond par une **redirection (302) vers un lien signé d'une heure** : Cloud Storage sert lui-même les réponses partielles. L'adresse n'apparaît jamais à l'écran, puisqu'elle est utilisée par la balise `<video>` du lecteur.
- **L'aperçu.** Il est relayé comme une photo.
- **Une vidéo pas encore prête.** Le téléchargement répond 409 `media_processing` (ou `media_failed`). Les DTO portent `status`, `duration_ms` et `has_poster`.
- **L'interface.** Elle affiche « Vidéo en préparation » ou « La vidéo n'a pas pu être préparée ».

### 5. Limites et rétention

- **Nombre** : 3 vidéos au plus par demande, comptées aussi dans les 10 pièces jointes ; 10 vidéos au plus par conversation. Une vidéo par message.
- **Rétention** : celle des médias d'intervention (ADR 0025). La vidéo et son aperçu sont effacés 7 jours après la clôture.
- **Mode hors ligne** : une vidéo n'entre ni dans la file de mutations ni dans les brouillons hors ligne. Il faut être en ligne pour l'envoyer. **Précision du 2026-12-28** : dans la messagerie, une vidéo choisie est gardée sur l'appareil avec le brouillon du message, et son envoi continue conversation quittée ; il n'est jamais relancé tout seul.

### 6. Mise en service progressive

Les vidéos ne sont proposées que si l'API connaît le bucket des sources et le job (`VIDEO_UPLOADS_BUCKET`, `VIDEO_JOB`, posées par Terraform) :

- **Cloud Run sans ces variables** : la fonction est simplement indisponible. `GET /v1/me/media-capabilities` répond `video.enabled = false` et l'interface cache le bouton.
- **Hors de Cloud Run** (local, tests) : le stockage en mémoire et un lanceur sans effet la rendent disponible.

Le code peut donc être fusionné et déployé avant que le Terraform soit appliqué.

## Conséquences

- **Image.** L'image de l'API embarque ffmpeg (paquet Debian) ; elle grossit d'environ 150 Mo. Une image séparée aurait doublé la construction et le déploiement.
- **Déploiement.** `deploy.yml` met à jour l'image du job à chaque déploiement de l'API, comme pour le job de migration. Si le job n'existe pas encore, l'étape est sautée.
- **Coût.** Une conversion de 45 s prend 1 à 3 minutes de job (4 processeurs). Le stockage est d'environ 90 Mo par vidéo pendant au plus 7 jours après la clôture, plus 30 jours de suppression réversible.
- **Tests.** Les tests de conversion réelle demandent ffmpeg. Ils sont ignorés si ffmpeg est absent de la machine de test ; ils ont été joués à la main.
- **Terraform.** Le bucket des sources, le job et les droits sont appliqués par un humain.
