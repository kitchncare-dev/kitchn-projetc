# 0030 : Lecture de la plaque signalétique

- **Date** : 2027-01-01
- **Statut** : **acceptée** par le propriétaire le 2027-01-01, avec l'écriture du Terraform et de l'étape de `deploy.yml` par l'agent.
- **Décidé par le propriétaire** : code lu d'abord sur l'appareil, puis modèle hébergé chez nous ; photo de la plaque demandée en premier et facultative ; lecture pendant que la personne continue ; résultat modifiable ; PaddleOCR-VL ; machine virtuelle admise si Cloud Run se révèle compliqué.
- **Précise** : `0008-stockage-fichiers-cloud-storage.md`, `0013-interface-hors-ligne-optimiste.md`. Fiche : `../../fonctionnalites/F32-scan-plaque.md`.

## Contexte
Marque, modèle et numéro de série se recopient à la main depuis une plaque souvent mal placée. Ils sont facultatifs, donc souvent vides ou faux, alors qu'ils servent à venir avec la bonne pièce.

Les champs, la route d'ajout de document et le type de document `SERIAL_PLATE` existent déjà (F08).

## Décision

### 1. Le code d'abord, sur l'appareil
- La photo est analysée sur l'appareil : Vision sur iPhone, bibliothèque libre `zxing-wasm` sur le site, chargée seulement à l'usage (les navigateurs n'ont pas tous un lecteur intégré).
- Sont compris : les identifiants GS1 (dont le numéro de série), les liens GS1 et les textes du type « S/N : … ». Un lien n'est **jamais ouvert**.
- Un code sans libellé (une simple suite de caractères) n'est pas deviné : numéro de série ou référence, rien ne le dit. Il sert seulement à confirmer ce que lit le modèle.
- Marque, modèle et numéro de série trouvés : rien n'est envoyé au modèle. S'il en manque un, la photo part au modèle ; les valeurs du code restent prioritaires.

### 2. Le modèle ensuite, chez nous
- **PaddleOCR-VL** (0,9 milliard de paramètres, licence Apache 2.0), servi par `llama-server` avec les fichiers GGUF publiés par PaddlePaddle. Version et empreinte figées, fichiers inclus dans l'image : rien n'est téléchargé au démarrage.
- **Il lit du texte, il ne range pas des champs.** Ses tâches annoncées sont la lecture, les tableaux, les formules, les graphiques, les tampons et le repérage. Le passage du texte au JSON est donc fait par **nos règles** : libellés courants en plusieurs langues (`S/N`, `Ser. No`, `Mod.`, `Type`, `kW`…), marques du catalogue, formats plausibles. Ces règles se testent sans le modèle et n'inventent rien : une valeur absente du texte lu n'est jamais proposée.
- Champs rendus : marque, modèle, numéro de série, puissance en kW. Le type d'équipement n'est proposé que si son nom exact du catalogue figure sur la plaque.

### 3. Service `plate-reader`
- Nouveau dossier `apps/plate-reader`, sur le modèle de `file-scanner` : un petit serveur Node et `llama-server` dans la même image. `POST /read` reçoit une image et rend les lignes lues et les champs.
- Service Cloud Run **privé**, appelé par `my-api` seulement. Son compte n'a accès ni à la base, ni aux fichiers, ni aux secrets. L'image n'est ni enregistrée ni écrite dans les journaux, le texte lu non plus.
- **GPU L4 en Belgique (`europe-west1`)**, de 0 à 1 instance. Je n'ai pas trouvé Paris parmi les régions GPU. Sans GPU, les mesures publiées par des tiers vont d'environ 5 à 18 s par petite image, et PaddleOCR le déconseille pour cette famille.

### 4. Route de l'API
`POST /v1/organizations/{id}/equipment-plate-readings`, permission `equipment.manage`, une image. Réponse directe, sans file ni table : **aucune migration**.

- L'API réécrit la photo comme tout dépôt (ADR 0028, position GPS retirée), appelle le service, puis rapproche la marque du catalogue.
- Plaque illisible : 200 avec des champs vides. Service arrêté, trop lent (60 s) ou non configuré (`PLATE_READER_URL` absente) : 503 `plate_reader_unavailable`. 20 lectures par heure et par personne, au-delà 429.

### 5. Parcours
1. « Nouvel équipement » s'ouvre sur **« Photographier la plaque »**, avec « Continuer sans plaque ».
2. La personne passe aussitôt au type et à la suite ; une ligne discrète indique « Lecture de la plaque… ».
3. Les champs **vides** se remplissent, avec la mention « Lu sur la plaque, à vérifier ». Un champ déjà saisi n'est **jamais** remplacé : la valeur lue est proposée dessous, à accepter d'un appui.
4. On peut enregistrer sans attendre la lecture. Rien n'est enregistré sans la personne.
5. La photo est jointe à la fiche comme document « plaque », par la route existante.
6. Depuis une fiche déjà créée, « Scanner la plaque » suit les mêmes règles : valeurs lues à côté des valeurs actuelles, enregistrées après validation.
7. Hors ligne, le code est lu et la photo gardée avec l'ajout ; le modèle n'est pas appelé. Le scan reste possible plus tard depuis la fiche.

## Approches comparées
| Option | Pour | Contre |
|---|---|---|
| **A. Cloud Run avec GPU, Belgique** (retenue) | arrêt automatique, mêmes outils de déploiement que le reste | première lecture lente après une pause ; quota GPU à obtenir |
| B. Cloud Run sans GPU, Paris | photo gardée à Paris, pas de quota | lent et déconseillé par l'éditeur |
| C. Machine virtuelle avec GPU | réglages libres, pas de démarrage à froid | payée jour et nuit, système à tenir à jour, réseau et déploiement à construire |
| D. Modèle qui rend directement du JSON (Qwen3-VL) | pas de règles à écrire | plus gros, peut inventer une valeur plausible ; écarté par le choix de PaddleOCR-VL |

**Passage de A à C** : si le quota GPU est refusé, ou si la première lecture après une pause dépasse 60 s en dev. Le service étant une image Docker, l'API et les applications ne changeraient pas.

## Coût
Environ **1,05 $ par heure allumée** en Belgique : carte 0,0001867 $ par seconde, processeur 0,000018 $ et mémoire 0,000002 $ l'unité par seconde, pour 4 processeurs et 16 Gio (minimum de Cloud Run pour cette carte ; le propriétaire indique 16 Go de mémoire et 4 Go de mémoire graphique pour le modèle). Rien sans lecture, hormis le stockage de l'image. Une instance reste allumée quelques minutes après chaque lecture. Une alerte de budget accompagne la mise en service.

## Qualité, avant la mise en service
- 20 à 30 photos réelles fournies par le propriétaire, **jamais dans le dépôt, qui est public**. Les tests du dépôt utilisent des plaques inventées.
- Seuil proposé : 9 numéros de série proposés sur 10 exacts. En dessous, le numéro lu n'est plus prérempli mais seulement suggéré.

## Conséquences
- Les photos de plaques transitent par la Belgique, dans l'Union européenne, sans y être gardées. Aucun tiers ne les reçoit.
- Un modèle de plus à tenir à jour.
- Deux lecteurs de codes (iPhone et site), tenus d'accord par un même fichier de cas de test.

## Répartition
- **Agents** : service, API, site, iPhone, tests.
- **Humain** : quota GPU, application du Terraform, photos d'essai. Le Terraform et l'étape de `deploy.yml` sont écrits par l'agent (accord du 2027-01-01).

## Lots
1. Service `plate-reader` et règles de lecture.
2. Route de l'API, inactive sans `PLATE_READER_URL`.
3. Site : ajout, puis fiche.
4. iPhone : ajout, puis fiche.
5. Terraform et déploiement en dev, mesure sur les photos réelles, puis prod.

## À vérifier avant le lot 5
- Belgique et minimum de 4 processeurs et 16 Gio pour la carte L4 : vus dans des extraits de la documentation de Google, pas sur la page entière.
- Délai de la première lecture sur Cloud Run et qualité sur de vraies plaques : non mesurés.

## Essai du 2027-01-01
Vrai modèle, 4 processeurs, sans GPU, 4 plaques **inventées** (inclinées, légèrement floues) : tous les caractères exacts, une ligne de texte par ligne de plaque, 19 à 38 s par image, 1,3 Gio de mémoire. La licence Apache 2.0 est confirmée par la fiche du modèle.

## Sources
- [Cloud Run : GPU](https://docs.cloud.google.com/run/docs/configuring/services/gpu), [tarifs](https://cloud.google.com/run/pricing), page lue le 2027-01-01
- [PaddleOCR-VL](https://huggingface.co/PaddlePaddle/PaddleOCR-VL), [fichiers GGUF](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.8-GGUF), [article de la version 1.5](https://arxiv.org/pdf/2601.21957) (liste des tâches)
- [Mesure sans GPU](https://huggingface.co/onvavite/PaddleOCR-VL-1.8-GGUF-Q8-Q5) (tiers)
