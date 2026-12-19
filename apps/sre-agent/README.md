# Agent SRE (AIOps)

Service Cloud Run `sre-agent` du projet AIOps (ADR 0018 à 0024, plan `docs/architecture/aiops/README.md`).

**État : lots 1 et 2.** L'agent reçoit les alertes Cloud Monitoring par Pub/Sub et les enregistre dans Firestore. Il **n'appelle aucun modèle et n'agit sur rien** : sa décision est toujours « observation seulement » (niveau L1).
Le modèle (lot 3, Gemini sur Vertex AI) et les actions (lots 4 et 5) viendront après l'acceptation des ADR 0020 à 0022.

## Fonctionnement
- `POST /pubsub/alerts`
  - Reçoit les messages poussés par l'abonnement `sre-agent-sub`.
  - Le jeton OIDC est vérifié : audience, et seul le compte `sre-pubsub-push-sa` est accepté.
- `GET /health` répond `{"status":"OK"}`.
- **Registre Firestore**
  - `incidents/{id}` : identifiant stable par incident Monitoring ; états `FIRING` et `RESOLVED`, réouverture, messages reçus dans le désordre.
  - `pubsub_messages/{messageId}` : déduplication des livraisons multiples.
  - `heartbeats/{date-heure}` : battements, toutes les 6 h.
- **Messages illisibles** (format inconnu, projet non surveillé) : accusés et journalisés, jamais rejoués.
- **Registre indisponible** : réponse 503. Pub/Sub relivre, puis met le message au rebut après 5 tentatives, et une alerte directe part.
- **Interrupteur général** (`control/kill_switch`) : lu à chaque incident. Absent ou illisible, il est considéré comme activé.
- **Étiquettes de ressource** : seule une liste blanche est gardée (composants, jamais de personne, ADR 0019).

## Commandes (depuis la racine du dépôt)
```bash
npm --prefix apps/sre-agent ci
```
```bash
npm --prefix apps/sre-agent run lint
```
```bash
npm --prefix apps/sre-agent run test
```
```bash
npm --prefix apps/sre-agent run build
```

## À vérifier sur le premier message réel (dev)
Le format exact des messages Pub/Sub de Cloud Monitoring n'a pas pu être relu dans la documentation de Google pendant le développement.
La lecture est donc tolérante : elle exige seulement `incident.incident_id` et `incident.state` (`open` ou `closed`).
Le journal `alert_received` du premier message réel permet de confirmer les champs, puis de resserrer le schéma.

## Infrastructure
`infra/modules/sre-agent` et `infra/envs/aiops-dev` (préparation du projet : `infra/envs/aiops-dev/README.md`).
