# plate-reader : lecture des plaques signalétiques

Service Cloud Run privé (ADR 0030). Il reçoit la photo d'une plaque, la fait lire par PaddleOCR-VL et rend les champs trouvés. Il ne garde rien et n'écrit au journal ni l'image, ni le texte lu.

- `POST /read` (octets JPEG, PNG ou WebP, 10 Mo au plus) → `{ lines, model, serial_number, power_kw }` ; un champ absent ou douteux vaut `null`. 400 `invalid_image`, 503 `read_failed`.
- `GET /health` → `{ "status": "OK" }`, une fois le modèle chargé.

La marque et le type sont reconnus par l'API, qui a le catalogue.

| Fichier | Rôle |
|---|---|
| `src/plate-rules.ts` | Du texte aux champs : libellés, puissances, refus du doute. Sans modèle, donc facile à tester |
| `src/model.ts` | Appel à `llama-server`, dans le même conteneur |
| `src/server.ts`, `src/main.ts` | Serveur HTTP et démarrage |
| `Dockerfile` | Moteur et modèle figés par empreinte |

## Essayer
```bash
npm --prefix apps/plate-reader ci
npm --prefix apps/plate-reader run test
```
Avec le vrai modèle (compter 20 à 45 s par photo avec 4 processeurs) :
```bash
docker build -t plate-reader-cpu apps/plate-reader
docker run --rm -p 8099:8080 plate-reader-cpu
node apps/plate-reader/scripts/image-check.mjs http://127.0.0.1:8099 <photo> <numéro de série attendu>
```
**Aucune vraie plaque dans le dépôt : il est public.**

## Mise en service
Le Terraform est appliqué par un humain, d'abord en dev. Tant que les deux valeurs de `infra/envs/<env>/main.tf` sont à `false`, rien n'est créé et l'API répond `plate_reader_unavailable`.

1. **Créer** : `plate_reader_created = true`, puis appliquer. Le plan doit seulement ajouter un compte de service, le service et deux droits.
2. **Déployer l'image** : GitHub > Actions > deploy > Run workflow, cocher seulement la lecture des plaques.
3. **Vérifier** les journaux : `plate-reader prêt en … s`.
4. **Activer** en dev : `plate_reader_enabled = true`, puis appliquer. Scanner de vraies plaques et relever la durée des requêtes `/read`, dont la première après une pause. Au-delà de 90 s, ne pas activer en prod : revoir l'ADR 0030.
5. **Alerte de budget** : console > Facturation > Budgets et alertes.

Retour arrière : `plate_reader_enabled = false`, puis appliquer. La saisie à la main reste possible.

## Ajouter une carte graphique
Il faut un compte Google Cloud payant et 1 au quota Cloud Run « Total Nvidia L4 GPU allocation without zonal redundancy », région `europe-west1`. Ajouter ensuite `plate_reader_gpu = true` au module `app` de `infra/envs/<env>/main.tf`, appliquer, puis relancer le déploiement de l'image : `deploy.yml` choisit le moteur CUDA. Jusque-là, l'ancienne image tourne sans se servir de la carte.

## Changer de version
Moteur : étiquette et empreinte dans `Dockerfile`, les deux images (`cuda` et `cpu`) à la même version. Modèle : révision et empreintes SHA-256 du dépôt Hugging Face. Refaire ensuite l'essai sur les photos réelles.
