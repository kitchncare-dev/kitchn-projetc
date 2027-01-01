# Lecture de la plaque signalétique : plan de réalisation

> **Pour les agents** : exécuter tâche par tâche (superpowers:executing-plans), en cochant les cases.

**But :** préremplir la fiche d'un équipement à partir d'une photo de sa plaque.
**Architecture :** code lu sur l'appareil, puis service privé `plate-reader` (PaddleOCR-VL rend du texte, nos règles en font des champs), appelé par une route de l'API sans table. Le client fusionne et ne remplace jamais une saisie.
**Technique :** Node 24, `llama-server`, NestJS 12, Next.js 16, `zxing-wasm`, Swift 6 et Vision, Terraform.
**Référence :** `docs/architecture/decisions/0030-lecture-plaque-signaletique.md`.

## Contraintes générales
- Ni image, ni texte lu dans les journaux ; rien gardé par le service.
- Une valeur absente du texte lu n'est jamais proposée ; dans le doute, champ vide.
- Aucune migration. Sans `PLATE_READER_URL` : 503 `plate_reader_unavailable`.
- 120 s au plus par lecture (60 s avant le passage sans carte graphique), 20 lectures par heure et par personne.
- Un lien lu dans un code n'est jamais ouvert.
- Aucune vraie plaque dans le dépôt.

## Points de vigilance (chacun a son test)
- Deux numéros de série différents sur la photo : champ vide (tâche 1).
- Puissances multiples (gaz et électricité) : champ vide (tâche 1).
- « Type de gaz : G20 » n'est pas un modèle (tâche 1).
- Réponse arrivée après une saisie ou après l'enregistrement : rien n'est écrasé (tâches 3 et 4).
- Plusieurs appareils identiques : numéro de série non repris (tâches 3 et 4).

## Tâche 1 : service `apps/plate-reader`
Produit `POST /read` (corps : octets JPEG, PNG ou WebP) → `{ lines: string[], model: string | null, serial_number: string | null, power_kw: number | null }` ; 400 `invalid_image`, 503 `read_failed`.
- [x] `src/plate-rules.ts` : `readFields(lines: string[]): PlateFields`, tests sur les sorties réelles du modèle.
- [x] `src/model.ts` : `toLines(text: string): string[]`, `class PlateModel { ready(); read(image, type) }` vers `llama-server` en local.
- [x] `src/server.ts`, `src/main.ts` : le port n'ouvre qu'une fois le modèle chargé.
- [x] `Dockerfile` : image et fichiers du modèle figés par empreinte ; essai réel de l'image.

## Tâche 2 : route de l'API
Produit `POST /v1/organizations/{id}/equipment-plate-readings` (multipart `file`) → `{ brand_id, brand_name, equipment_type_id, equipment_type_name, model, serial_number, power_kw }`, chaque champ nul si non lu.
- [x] `plate-reader.ts` (client), `plate-catalog.ts` (`findName(lines, names)`), contrôleur et service, tests unitaires.
- [x] e2e : succès, illisible, service absent, autre organisation, sans permission, mauvais fichier, limite.

## Tâche 3 : site
- [x] `lib/plate/plate-code.ts` : `parsePlateCode(text)` ; cas partagés avec l'iPhone dans un même fichier JSON.
- [x] `lib/plate/plate-merge.ts` : champ vide rempli, champ saisi suggéré.
- [x] Étape « plaque » de l'ajout, puis « Scanner la plaque » sur la fiche ; photo jointe en `SERIAL_PLATE`.

## Tâche 4 : iPhone
- [x] `KitchnCore/PlateCode.swift` et fusion, sur les mêmes cas ; Vision dans l'application ; parcours XCUITest.

## Tâche 5 : infrastructure
- [x] `infra/modules/app/plate-reader.tf`, variables `plate_reader_created` et `plate_reader_enabled` (fausses), accès de `my-api` seul.
- [x] `deploy.yml` : job `deploy-plate-reader` séparé.
