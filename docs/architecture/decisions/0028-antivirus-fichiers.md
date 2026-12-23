# 0028 : Analyse des fichiers déposés (antivirus)

- **Date** : 2026-12-23
- **Statut** : **acceptée** par le propriétaire le 2026-12-23, avec les trois choix proposés (section « Choix du propriétaire »). Lot 1 (photos) fait. Lot 2 (PDF et HEIC) : code et Terraform écrits, **inactif** tant que le service n'est pas déployé (`apps/file-scanner/README.md`, « Mise en service »).
- **Précise** : `0008-stockage-fichiers-cloud-storage.md` (ligne « Antivirus », reportée), `0026-videos-intervention.md`.

## Contexte

Les fichiers passent d'une organisation à l'autre : un technicien ouvre la pièce jointe d'un restaurateur, un restaurateur ouvre les photos d'un technicien, l'administration ouvre des justificatifs. Aucun n'est analysé : `files.scan_status` vaut toujours `NOT_SCANNED` et rien ne le lit.

Ce qui protège déjà :

- le type réel est contrôlé par les premiers octets (JPEG, PNG, WebP, HEIC, PDF), 10 Mo au plus ;
- le stockage est privé, servi par un lien court et avec le type enregistré ;
- les **vidéos** sont converties par ffmpeg : le fichier d'origine n'est jamais servi (ADR 0026).

Le risque n'est pas le même selon le type :

| Type | Où | Risque |
|---|---|---|
| PDF | pièces jointes d'une demande, justificatifs, documents d'équipement | **le plus élevé** : un PDF peut porter un script, un lien ou un fichier joint, et s'ouvre dans un logiciel de bureau |
| Photo | partout, dont la messagerie (F22) et le compte rendu (F16) | faible : il faut une faille du décodeur d'images. Mais une photo garde la **position GPS** et l'appareil si le navigateur ne l'a pas recompressée (contournable) |
| Vidéo | demandes, messagerie | déjà réencodée |

## Options pour le service

| Option | Avantages | Inconvénients |
|---|---|---|
| **A. ClamAV hébergé chez nous** (Cloud Run) | libre et gratuit ; les fichiers restent dans notre projet, à Paris ; schéma documenté par Google | 3 à 4 Gio de mémoire ; signatures à tenir à jour ; détecte surtout les menaces connues |
| B. Service externe par API (VirusTotal) | plusieurs moteurs, rien à héberger | l'API publique est interdite en usage commercial et les fichiers envoyés sont partagés avec des tiers : **exclu** pour des Kbis et des photos de clients. L'offre privée est payante et reste un sous-traitant de plus |
| C. Réencodage seul, sans antivirus | immédiat, efface la position GPS | ne traite pas les PDF |

## Décision

**ClamAV hébergé chez nous pour les PDF, réencodage immédiat pour les photos.** Les vidéos ne changent pas.

### 1. Photos : réencodées par l'API au dépôt
- L'image est décodée puis réécrite : seul le résultat est enregistré. Un contenu caché après l'image et les métadonnées (GPS, appareil) disparaissent ; l'orientation est appliquée.
- Pas d'attente dans la messagerie ni dans le compte rendu. `scan_status` passe à `CLEAN`.
- Image illisible : refusée, 422 `unreadable_photo`. 50 mégapixels au plus avant décodage, et une seule photo décodée à la fois par instance : 290 Mo mesurés pour le processus au pire cas.
- Plus grand côté ramené à 3000 px, comme le fait déjà le navigateur.
- **Bibliothèque** : `sharp` (licence Apache 2.0, binaires fournis par npm, sans script d'installation). Une photo de 12 mégapixels prend environ 0,2 s.
- **HEIC** (iPhone) : `sharp` ne sait pas le décoder (vérifié, version 0.35.6). Le navigateur le convertit quand il le peut (Safari) ; sinon la photo suit le circuit des PDF.

### 2. PDF et photos HEIC : analysés par ClamAV
- **Service Cloud Run privé** `file-scanner`, image à part (ClamAV et un petit serveur), 1 processeur et 4 Gio, dimensionnement de départ du guide de Google. Son compte de service lit seulement le bucket des fichiers et celui des signatures ; il n'a accès ni à la base ni aux secrets.
- **Verdict** : seule la réponse exacte de ClamAV « OK » vaut « sain ». Analyse trop longue, contenu décompressé trop gros (25 Mo par élément, 200 Mo en tout) : erreur, le PDF reste en attente et l'alerte `file_scan_late` part au bout d'une heure. Un tel fichier demande une décision humaine.
- **Appel** : après le dépôt, une tâche BullMQ (file `files`) du worker demande l'analyse, puis enregistre le verdict par une fonction `SECURITY DEFINER` (`app_runtime` garde `SELECT, INSERT` sur `files`). Un balayage toutes les 5 minutes reprend les oubliés.
- **Signatures** : copie dans un bucket, rafraîchie par une tâche planifiée ; télécharger depuis Cloud Run à chaque démarrage risque d'être bloqué par ClamAV (adresses partagées). Alerte si la copie a plus de 48 h.

### 3. Lecture : fermée par défaut
| État | Organisation qui a déposé | Autres organisations et administration |
|---|---|---|
| `NOT_SCANNED` | lisible | refusé, 409 `file_scan_pending` : « Analyse en cours » |
| `CLEAN` | lisible | lisible |
| `INFECTED` | refusé, 410 `file_infected` | refusé |

- Le contrôle est placé dans `FilesService.signedUrl`, seul point de sortie des fichiers : chaque appelant lui donne l'organisation du lecteur (`reader`).
- Fichier infecté : jamais servi, déposant prévenu (notification et e-mail), trace `file.infected` dans le journal de l'administration, journal `file_infected` pour l'alerte. Il n'est pas supprimé (ADR 0008).
- **Service en panne** : les PDF restent en attente et une alerte part. On n'ouvre jamais un PDF non analysé.
- **Fichiers existants** : les PDF sont repris par le balayage. Les photos déjà déposées restent servies telles quelles.

### 4. Mise en service progressive
Sans l'adresse du service (`FILE_SCANNER_URL`), le comportement actuel est gardé. Le code peut être fusionné avant le Terraform.

## Répartition
- **Agents** : API, worker, migration (relue par un humain), écrans, image du service, tests avec le fichier de test EICAR.
- **Humain** : Terraform (service, bucket des signatures, tâche planifiée, comptes), étape de `deploy.yml`, alertes.

## Conséquences
- **Coût** : réglé par le nombre minimal d'instances. À 0, presque rien, mais la première analyse attend le chargement des signatures (de l'ordre d'une minute, à mesurer). À 1, une machine reste allumée : environ 33 $ par mois et par environnement au repos (1 processeur et 4 Gio à 0,0000025 $ l'unité par seconde, tarif de Paris facturé à la requête), plus le temps d'analyse. Proposition : **0 partout au lancement**, un PDF pouvant attendre.
- **Limite** : un antivirus ne détecte pas tout. Un PDF piégé inconnu, un lien d'hameçonnage ou un PDF protégé par mot de passe (contenu illisible pour ClamAV) peut passer.
- Une image réencodée perd un peu de qualité et l'original n'est pas gardé.

## Choix du propriétaire (2026-12-23)
1. **Service** : ClamAV hébergé chez nous.
2. **Périmètre** : ClamAV pour les PDF, réécriture des photos.
3. **Attente** : un PDF non analysé est caché aux autres.

## Sources
- [Google : analyser les fichiers déposés sur Cloud Storage](https://docs.cloud.google.com/architecture/automate-malware-scanning-for-documents-uploaded-to-cloud-storage) et [son déploiement](https://docs.cloud.google.com/architecture/automate-malware-scanning-for-documents-uploaded-to-cloud-storage/deployment)
- [ClamAV : documentation](https://docs.clamav.net)
- [VirusTotal : API publique et privée](https://docs.virustotal.com/reference/public-vs-premium-api), [conditions d'utilisation](https://docs.virustotal.com/docs/terms-of-service)
- [Cloud Run : tarifs](https://cloud.google.com/run/pricing), page lue le 2026-12-23

Les autres pages n'ont été vues que par résultats de recherche (accès bloqué depuis la session) : les relire avant de fixer la mémoire.
