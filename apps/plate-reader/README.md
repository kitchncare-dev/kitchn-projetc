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
Avec le vrai modèle, sans carte graphique (compter 20 à 40 s par photo) :
```bash
docker build --build-arg ENGINE=cpu -t plate-reader-cpu apps/plate-reader
docker run --rm -p 8099:8080 plate-reader-cpu
node apps/plate-reader/scripts/image-check.mjs http://127.0.0.1:8099 <photo> <numéro de série attendu>
```
**Aucune vraie plaque dans le dépôt : il est public.**

## Changer de version
Moteur : étiquette et empreinte dans `Dockerfile`, les deux images (`cuda` et `cpu`) à la même version. Modèle : révision et empreintes SHA-256 du dépôt Hugging Face. Refaire ensuite l'essai sur les photos réelles.
