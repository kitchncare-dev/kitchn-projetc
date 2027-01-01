# plate-reader : lecture des plaques signalétiques

Service Cloud Run privé (ADR 0030). Il reçoit la photo d'une plaque, la fait lire par PP-OCRv6 et rend ce qu'il y trouve. Il ne garde rien et n'écrit jamais l'image au journal.

- `POST /read` (octets JPEG, PNG ou WebP, 10 Mo au plus) → `{ lines, model, serial_number, power_kw, details }` ; un champ absent ou douteux vaut `null`, `details` est une liste de `{ label, value }`. 400 `invalid_image`, 503 `read_failed`.
- `GET /health` → `{ "status": "OK" }`, une fois le modèle chargé.

La marque et le type sont reconnus par l'API, qui a le catalogue.

| Fichier | Rôle |
|---|---|
| `src/plate-rules.ts` | Du texte aux champs : libellés, puissances, refus du doute. Sans modèle, donc facile à tester |
| `src/plate-details.ts` | Le reste de la plaque : tension, gaz, poids… et les couples « libellé, valeur » imprévus |
| `src/ocr.ts`, `src/geometry.ts` | Trouver les lignes sur la photo, les redresser, les lire |
| `src/server.ts`, `src/main.ts` | Serveur HTTP et démarrage |
| `Dockerfile` | Modèles figés par empreinte |

## Essayer
```bash
npm --prefix apps/plate-reader ci
npm --prefix apps/plate-reader run test
```
Avec le vrai modèle (moins de 2 s par photo avec 4 processeurs) :
```bash
docker build -t plate-reader apps/plate-reader
docker run --rm -p 8099:8080 plate-reader
node apps/plate-reader/scripts/image-check.mjs http://127.0.0.1:8099 <photo> <numéro de série attendu>
```
**Aucune vraie plaque dans le dépôt : il est public.**

## Mise en service
Le Terraform est appliqué par un humain, d'abord en dev. Tant que les deux valeurs de `infra/envs/<env>/main.tf` sont à `false`, rien n'est créé et l'API répond `plate_reader_unavailable`.

1. **Créer** : `plate_reader_created = true`, puis appliquer. Le plan doit seulement ajouter un compte de service, le service et deux droits.
2. **Déployer l'image** : GitHub > Actions > deploy > Run workflow, cocher seulement la lecture des plaques.
3. **Vérifier** les journaux : `plate-reader prêt en … ms`.
4. **Activer** en dev : `plate_reader_enabled = true`, puis appliquer. Scanner de vraies plaques et relever la durée des requêtes `/read`, dont la première après une pause. Au-delà de 10 s, ne pas activer en prod : revoir l'ADR 0030.
5. **Alerte de budget** : console > Facturation > Budgets et alertes.

Retour arrière : `plate_reader_enabled = false`, puis appliquer. La saisie à la main reste possible.

## Lire les journaux
Chaque lecture écrit `plate_read lines=… fields=… details=… bytes=… ms=…` : `fields` compte le modèle, le numéro de série et la puissance (3 au plus), `details` les autres informations. En dev seulement, une ligne `plate_text` donne aussi le texte lu et ce que les règles en ont tiré (`plate_reader_log_text`, variable `LOG_PLATE_TEXT`) : c'est elle qui montre quel libellé manque.

## Changer de version
Modèles : révision et empreintes SHA-256 des dépôts Hugging Face, dans `Dockerfile` ; les réglages publiés avec eux (`inference.yml`) sont repris en tête de `src/ocr.ts`. `onnxruntime-node` reste à 1.27.0 : les versions à partir de 1.29 envoient des mesures d'usage à Microsoft, et un test les refuse. Refaire ensuite l'essai sur les photos réelles.
