# Agent SRE (AIOps)

Service Cloud Run `sre-agent` du projet AIOps (ADR 0018 à 0024, plan `docs/architecture/aiops/README.md`).

**État : lots 1 à 3.** L'agent reçoit les alertes Cloud Monitoring par Pub/Sub, les enregistre dans Firestore et, à l'ouverture d'un incident, demande un diagnostic à Gemini (Vertex AI). La proposition est **enregistrée, jamais exécutée** : la décision est toujours « observation seulement » (niveau L1).
Les actions (lots 4 et 5) viendront après l'acceptation des ADR 0020 à 0022.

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

## Diagnostic (lot 3)
Déclenché à l'ouverture ou à la réouverture d'un incident, jamais sur une fermeture ni sur un doublon. Il tourne dans la requête (Cloud Run facture le processeur à la requête).

1. **Contexte**, construit champ par champ (`src/diagnostics/`) : alerte, documentation de la politique, 5 derniers incidents de la même politique, révisions et trafic du service, requêtes par classe de statut, requêtes comptées par gabarit de route, journaux système de Cloud Run, état de l'instance Cloud SQL. Une source en panne est notée dans `contextGaps`, le diagnostic continue.
2. **Barrière** : e-mail, UUID, téléphone ou adresse IP trouvés dans le contexte → aucun appel (`skipped_pii`).
3. **Plafonds** du jour (`usage/{jour}`) : appels et jetons ; dépassés → `skipped_budget`.
4. **Appel** (`src/llm/vertex-gemini.ts`) sous un délai global (`DIAGNOSIS_BUDGET_MS`, 45 s) ; 2 tentatives au plus.
5. **Validation** (`src/llm/schemas.ts`) : JSON strict, action du catalogue (`src/llm/catalogue.ts`), cible en liste blanche, révision connue. Sinon `invalid_output`, sans proposition.
6. **Enregistrement** : `diagnostics/{id}` et `diagnosisStatus` sur l'incident (`done`, `invalid_output`, `unavailable`, `skipped_*`). Le message Pub/Sub est toujours accusé.

Configuration : `LLM_MODEL` (vide = diagnostic désactivé), `LLM_LOCATION`, `LLM_MAX_OUTPUT_TOKENS`, `LLM_DAILY_MAX_CALLS`, `LLM_DAILY_MAX_TOKENS`, `DIAGNOSIS_BUDGET_MS`, `APP_REGION`, `CLOUD_RUN_SERVICES`, `CLOUD_SQL_INSTANCES` (posées par Terraform).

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

De même, le format de l'appel `generateContent` a été relu dans les types du SDK `@google/genai`, pas par un appel réel : le journal `diagnosis_recorded` du premier incident le confirmera.

## Infrastructure
`infra/modules/sre-agent` et `infra/envs/aiops-dev` (préparation du projet : `infra/envs/aiops-dev/README.md`).
