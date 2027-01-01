# 0030 : Lecture de la plaque signalétique

- **Date** : 2027-01-01
- **Statut** : **acceptée** par le propriétaire le 2027-01-01, avec l'écriture du Terraform et de l'étape de `deploy.yml` par l'agent. **Modifiée le 2027-01-01** par le propriétaire : sans carte graphique, que le compte d'essai de Google Cloud n'autorise pas ; puis, après les premières lectures en dev, **PP-OCRv6 à la place de PaddleOCR-VL**, 8 processeurs conservés, et toutes les informations utiles de la plaque proposées.
- **Décidé par le propriétaire** : code lu d'abord sur l'appareil, puis modèle hébergé chez nous ; photo de la plaque demandée en premier et facultative ; lecture pendant que la personne continue ; résultat modifiable ; PP-OCRv6 (d'abord PaddleOCR-VL) ; machine virtuelle admise si Cloud Run se révèle compliqué.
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
- **PP-OCRv6 small** (licence Apache 2.0), deux petits modèles publiés par PaddlePaddle au format ONNX, 31 Mo en tout : l'un trouve les lignes de texte, l'autre les lit. Exécutés dans le serveur Node par `onnxruntime-node`, photo préparée par `sharp`. Révisions et empreintes figées, fichiers inclus dans l'image : rien n'est téléchargé au démarrage.
- **Il lit du texte, il ne range pas des champs.** Le passage du texte au JSON est fait par **nos règles** : libellés courants en plusieurs langues (`S/N`, `Serien-Nr.`, `Mod.`, `kW`…), marques du catalogue, formats plausibles. Elles se testent sans le modèle et n'inventent rien : une valeur absente du texte lu n'est jamais proposée.
- Une ligne lue avec moins de 60 % de confiance est écartée. Une plaque posée de côté ou à l'envers est relue dans le bon sens.
- **Aucune télémétrie** : à partir de la version 1.29, `onnxruntime-node` envoie des mesures d'usage à Microsoft. La version est figée à 1.27.0, la dernière sans ce code ; un test échoue si une mise à jour le ramène.
- Champs rendus : marque, modèle, numéro de série, puissance en kW (la puissance totale si la plaque en donne plusieurs). Le type d'équipement n'est proposé que si son nom exact du catalogue figure sur la plaque.

- **Le reste de la plaque** : tension, fréquence, intensité, gaz, fluide frigorigène et sa charge, année, indice de protection, poids, températures… avec un libellé en français, et tout autre couple « libellé, valeur » lisible, sous le libellé de la plaque. Trente au plus, modifiables et retirables. Gardés dans `equipment.plate_details`, ils sont montrés au technicien **après l'acceptation** : un texte libre pourrait porter des coordonnées.

### 3. Service `plate-reader`
- Nouveau dossier `apps/plate-reader`, sur le modèle de `file-scanner` : un petit serveur Node. `POST /read` reçoit une image et rend les lignes lues, les champs et les autres informations.
- Service Cloud Run **privé**, appelé par `my-api` seulement. Son compte n'a accès ni à la base, ni aux fichiers, ni aux secrets. L'image n'est ni enregistrée ni écrite dans les journaux. Le texte lu va au journal **en dev seulement** (`plate_reader_log_text`), pour comprendre une plaque mal lue.
- **Sans carte graphique, en Belgique (`europe-west1`)** : 8 processeurs, 4 Gio, de 0 à 2 instances (quota de 20 processeurs par région), une photo à la fois chacune. Éteint quand personne ne scanne. La région reste celle choisie quand une carte graphique était envisagée.

### 4. Route de l'API
`POST /v1/organizations/{id}/equipment-plate-readings`, permission `equipment.manage`, une image. Réponse directe, sans file ni table. Une migration ajoute seulement la colonne `equipment.plate_details`.

- L'API réécrit la photo comme tout dépôt (ADR 0028, position GPS retirée), appelle le service, puis rapproche la marque du catalogue.
- Plaque illisible : 200 avec des champs vides. Service arrêté, trop lent (120 s) ou non configuré (`PLATE_READER_URL` absente) : 503 `plate_reader_unavailable`. 20 lectures par heure et par personne, au-delà 429.

### 5. Parcours
1. « Nouvel équipement » s'ouvre sur **« Photographier la plaque »**, avec « Continuer sans plaque ».
2. La personne passe aussitôt au type et à la suite ; une ligne discrète indique « Lecture de la plaque… ».
3. Les champs **vides** se remplissent, avec la mention « Lu sur la plaque, à vérifier ». Un champ déjà saisi n'est **jamais** remplacé : la valeur lue est proposée dessous, à accepter d'un appui.
4. On peut enregistrer sans attendre la lecture. Rien n'est enregistré sans la personne.
5. La photo est jointe à la fiche comme document « plaque », par la route existante.
6. Depuis une fiche déjà créée, « Scanner la plaque » suit les mêmes règles : valeurs lues à côté des valeurs actuelles, enregistrées après validation.
7. Hors ligne, le code est lu et la photo gardée avec l'ajout ; le modèle n'est pas appelé. Le scan reste possible plus tard depuis la fiche.

## Approches comparées
Comparaison de départ, avec PaddleOCR-VL. PP-OCRv6 rend la carte graphique et la machine virtuelle inutiles : leur réglage Terraform est retiré.

| Option | Pour | Contre |
|---|---|---|
| A. Cloud Run avec GPU, Belgique (retenue d'abord, gardée en réserve) | arrêt automatique, mêmes outils de déploiement que le reste | compte payant et quota GPU à obtenir ; environ 1 $ par heure allumée |
| **B. Cloud Run sans GPU, Belgique** (retenue) | possible avec le compte d'essai, arrêt automatique, payé pendant les lectures seulement, image légère | lent (voir l'essai), et déconseillé par PaddleOCR pour cette famille |
| C. Machine virtuelle avec GPU | réglages libres, pas de démarrage à froid | payée jour et nuit, système à tenir à jour, réseau et déploiement à construire |
| D. Modèle qui rend directement du JSON (Qwen3-VL) | pas de règles à écrire | plus gros, peut inventer une valeur plausible ; écarté par le choix de PaddleOCR-VL |

**Si l'attente gêne encore** (propriétaire, 2027-01-01) : lecture en arrière-plan après l'enregistrement, qui remplirait la fiche sans rien demander. À décider, car cela lèverait la règle « rien n'est enregistré sans la personne ».

## Coût
Environ 0,0002 $ par seconde de lecture (8 processeurs à 0,000024 $, 4 Gio à 0,0000025 $, tarifs relevés par des tiers), pour une à deux secondes par photo. La part gratuite de Cloud Run est partagée avec les autres services. Une alerte de budget accompagne la mise en service.

## Qualité, avant la mise en service
- 20 à 30 photos réelles fournies par le propriétaire, **jamais dans le dépôt, qui est public**. Les tests du dépôt utilisent des plaques inventées.
- Seuil proposé : 9 numéros de série proposés sur 10 exacts. En dessous, le numéro lu n'est plus prérempli mais seulement suggéré.

## Conséquences
- Les photos de plaques transitent par la Belgique, dans l'Union européenne, sans y être gardées. Aucun tiers ne les reçoit.
- Un modèle de plus à tenir à jour.
- Deux lecteurs de codes (iPhone et site), tenus d'accord par un même fichier de cas de test.

## Répartition
- **Agents** : service, API, site, iPhone, tests.
- **Humain** : application du Terraform, photos d'essai. Le Terraform et l'étape de `deploy.yml` sont écrits par l'agent (accord du 2027-01-01).

## Lots
1. Service `plate-reader` et règles de lecture.
2. Route de l'API, inactive sans `PLATE_READER_URL`.
3. Site : ajout, puis fiche.
4. iPhone : ajout, puis fiche.
5. Terraform et déploiement en dev, mesure sur les photos réelles, puis prod.

## À vérifier en dev
- Durée de PP-OCRv6 avec les 8 processeurs de Cloud Run, et de la première lecture après une pause.
- Qualité sur de vraies plaques : gravure, saleté, reflet sur le texte.

## Essais du 2027-01-01
| | PaddleOCR-VL | PP-OCRv6 small |
|---|---|---|
| Cloud Run, 8 processeurs, vraies plaques | 40 à 44 s | à mesurer |
| Ici, 4 processeurs, plaques inventées | 19 à 55 s | 0,5 à 0,8 s ; 1,3 à 2 s de côté ou à l'envers |
| Plaque de 18 lignes, floue, de biais | un numéro de série faux d'un caractère | 18 lignes exactes |
| Modèle | 1,8 Go | 31 Mo |

PaddleOCR-VL passait presque tout son temps à analyser l'image : ni les processeurs en plus, ni une image réduite n'y changeaient rien.

## Sources
- [Cloud Run : GPU](https://docs.cloud.google.com/run/docs/configuring/services/gpu), [tarifs](https://cloud.google.com/run/pricing), page lue le 2027-01-01
- PP-OCRv6 : [détection](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_det_onnx), [lecture](https://huggingface.co/PaddlePaddle/PP-OCRv6_small_rec_onnx)
- [PaddleOCR-VL](https://huggingface.co/PaddlePaddle/PaddleOCR-VL), [fichiers GGUF](https://huggingface.co/PaddlePaddle/PaddleOCR-VL-1.8-GGUF) (abandonné)
