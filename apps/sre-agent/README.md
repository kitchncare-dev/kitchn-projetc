# Agent SRE (AIOps)

Service Cloud Run `sre-agent` du projet AIOps (ADR 0018 à 0024, plan `docs/architecture/aiops/README.md`).

**Vue d'ensemble, liste des runbooks et alertes couvertes : `docs/architecture/aiops/guide.md`.**

**État : lots 1 à 5, en dev.** L'agent reçoit les alertes Cloud Monitoring par Pub/Sub, les enregistre dans Firestore et, à l'ouverture d'un incident, demande un diagnostic à Gemini (Vertex AI). Le moteur de règles décide ensuite de la proposition. En dev (L2), une action s'exécute seulement après « Approuver » sur Telegram ; staging et prod restent en L1 (aucune exécution).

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

## Diagnostic (lots 3 et 3 bis)
Déclenché à l'ouverture ou à la réouverture d'un incident, jamais sur une fermeture ni sur un doublon. Il tourne dans la requête (Cloud Run facture le processeur à la requête).

1. **Composants** (`policies/components.yaml`, `src/diagnostics/components.ts`) : l'alerte est rattachée à ses composants par les étiquettes `service_name`, `database_id`, `instance_id` (ressource ou métrique), l'adresse d'un test de disponibilité, puis le nom de la règle d'alerte (`/dbup`, `worker`…) ; leurs dépendances directes sont ajoutées.
2. **Contexte**, construit champ par champ sur **5 h** (`src/diagnostics/`) : alerte et documentation, 5 derniers incidents de la même politique ; pour chaque composant, sa **configuration en direct** (Cloud Run : accès, révision prête, conditions, instances, ressources, sondes, noms des variables ; Cloud SQL : état, palier, disque, opérations récentes ; Redis : état, mémoire, version) ; pour les services de l'alerte, révisions, requêtes par classe de statut, requêtes comptées par gabarit de route, journaux système de Cloud Run et **erreurs de l'application masquées** (gravité WARNING et plus, ou écrites sur `stderr` ; 50 groupes). Une source en panne est notée dans `contextGaps` (`composant:source`), le diagnostic continue.
3. **Barrière** (`src/diagnostics/privacy.ts`) : le texte des journaux est masqué (`<email>`, `<id>`, `<ip>`, `<token>`…) ; une ligne où un motif subsiste est écartée ; un motif dans le contexte final → aucun appel (`skipped_pii`).
4. **Plafonds** du jour (`usage/{jour}`) : une réservation par tentative, tous les jetons comptés (enquête comprise) ; dépassés → `skipped_budget`.
5. **Appel** (`src/llm/vertex-gemini.ts`) sous un délai global (`DIAGNOSIS_BUDGET_MS`, 90 s en dev) ; 2 tentatives au plus. À la première, le modèle peut **enquêter** avec 5 outils de lecture (`src/diagnostics/investigation.ts` : configuration d'un composant, révisions, erreurs, métriques, journaux de plateforme ; fenêtre 1, 5 ou 24 h), **6 appels au plus**, arrêtés 15 s avant la fin du budget ; chaque résultat repasse par la barrière. Les appels sont enregistrés (`toolCalls`).
6. **Validation** (`src/llm/schemas.ts`) : JSON strict, action du catalogue (`src/llm/catalogue.ts`), cible en liste blanche, révision connue (contexte ou outil). Sinon `invalid_output`, sans proposition.
7. **Enregistrement** : `diagnostics/{id}` et `diagnosisStatus` sur l'incident (`done`, `invalid_output`, `unavailable`, `skipped_*`). Le message Pub/Sub est toujours accusé.

## Décision (lot 4)
Moteur de règles (`src/policy/engine.ts`), pur et sans modèle, sur les règles versionnées de `policies/` (ADR 0021) :
- `actions.yaml` : catalogue, niveau certifié, approbation, diagnostics et gravités prévus, seuil de confiance ;
- `permissions.yaml` : cibles permises et niveau d'autonomie, par environnement ;
- `thresholds.yaml` : bornes des paramètres, carence, limites, disjoncteur, expiration des approbations ;
- `components.yaml` : composants lus pour le diagnostic et rattachement des alertes (pas une règle de décision, mais versionné avec elles).

Les fichiers sont validés au démarrage (un fichier invalide arrête le service) et leur empreinte accompagne chaque décision.
Le décideur (`src/policy/decider.ts`) lit l'interrupteur, le disjoncteur (`control/circuit_breaker`) et les actions récentes (`actions/`), applique le moteur et, seulement si la décision est `allowed` ou `needs_approval`, réserve l'action dans une transaction (`actions/{incident-runbook}`, verrou `locks/{cible}`).
En L1, la décision est toujours un refus, accompagnée de `simulated` : ce que les autres règles auraient décidé. Toute erreur = refus.

Réarmer le disjoncteur : `/sre_rearmer` sur Telegram, ou dans la console Firestore, `control/circuit_breaker` → `open = false`, `resetAt` = maintenant.

## Telegram, approbation et exécution (lot 5)
- Chaque diagnostic est envoyé au propriétaire par le pont Telegram (`src/notify/`) : alerte, diagnostic, action proposée, décision, et ce que les règles auraient décidé si un blocage (interrupteur, L1) l'a empêché.
- En L2 (dev seulement, validé le 2026-12-20), une action `needs_approval` arrive avec « Approuver » / « Refuser ». Le pont transmet le clic à `POST /approvals` ; `src/approvals/approval-service.ts` revérifie tout (échéance, version des règles, niveau, interrupteur, disjoncteur), passe l'action en `running` une seule fois, lance le workflow (`src/approvals/workflow-executor.ts` : `sre-cloud-run-rollback`, `sre-cloud-run-scale`) et répond par le compte rendu.
- `POST /control` (pont seulement) : `/sre_on` désactive l'interrupteur, `/sre_off` l'active, `/sre_rearmer` réarme le disjoncteur, `/valider` enregistre la configuration de référence (`baseline_capture`) ; `maintenance_on` / `maintenance_off` / `maintenance_status` sont envoyés par `/shutdown`, `/start_all` et le relais des alertes.
- **Mode maintenance** (`control/maintenance`, créé inactif par Terraform) : posé par `/shutdown`, levé par `/start_all` quand tout est rallumé. Une alerte est enregistrée sans diagnostic (`diagnosis_skipped_maintenance`), aucune approbation ne s'exécute (maintenance active ou illisible = bloquée), et les workflows refusent d'agir. Limite connue : un incident ouvert pendant la maintenance et toujours ouvert après `/start_all` n'est ni diagnostiqué ni renotifié (seule une réouverture le sera).
- **Configuration de référence** (`baselines/{service}`, `src/baselines/`) : `ingress` et nombre d'instances de `my-api` et `my-web-app`, fixés par `/valider` ; au battement (toutes les 6 h, hors maintenance), l'agent crée une première référence s'il n'y a aucun incident en cours, puis la reconfirme seulement si le service y est conforme (jamais remplacée automatiquement par une configuration différente). Elle est donnée au modèle (`reference_config`) et sert au runbook `restore_cloud_run_config` (fiche dans l'ADR 0021) : les valeurs envoyées au workflow `sre-cloud-run-restore` sont celles de la référence, jamais celles du modèle ; approbation toujours exigée.
- **Runbooks exécutables** (`WORKFLOWS`, `src/approvals/workflow-executor.ts`) : `rollback_cloud_run`, `scale_cloud_run`, `restore_cloud_run_config`, et en dev seulement `restart_cloud_run` (worker), `limit_cloud_run_instances` (`my-api`), `run_cloud_run_job` (signatures antivirus), `cloud_sql_scale`. Un test vérifie que chaque runbook « change » a son workflow dans Terraform. Fiches : ADR 0021.
- **Vérification après action** (`src/verification/`, ADR 0021) : un workflow réussi met l'action en `verifying`, pas en `succeeded`. Le top Cloud Scheduler `sre-verify` (toutes les 5 min, `kind = "verify"`) et le battement relisent les actions `running` (issue du workflow, par le nom d'exécution enregistré au lancement) et `verifying`. Verdict par le code : changement en place sur la cible, incident résolu sans réouverture depuis 10 min et aucun autre incident en cours sur la même alerte ou la même cible, part de 5xx sous 5 % (neutre sous 20 requêtes) → `succeeded` ; changement absent ou rechute → `verification_failed` aussitôt ; sinon échec à 60 min. Chaque verdict est envoyé sur Telegram ; un échec ne déclenche aucune autre action et compte pour le disjoncteur. Maintenance : vérification suspendue, `unverified` à l'échéance. Seuils : `policies/thresholds.yaml`, bloc `verification`. Déployer l'image avant d'appliquer le job `sre-verify` (une image plus ancienne journaliserait ses messages comme illisibles).
- Interrupteur activé (valeur par défaut) : toute décision est refusée en amont, aucune action n'est réservée, donc pas de bouton (le message montre ce que les règles auraient décidé).
- Test conseillé : `/sre_on`, puis alerte réelle ; 1) « Refuser » sur une première proposition (aller-retour complet, rien d'exécuté) ; 2) sur la suivante, `/sre_off` puis « Approuver » : réponse « non exécutée, interrupteur général activé », boutons rendus ; 3) `/sre_on` puis « Approuver » : exécution et compte rendu.
- Une proposition n'arrive avec des boutons que si les règles la permettent : retour arrière seulement pour `deployment_regression`, gravité critique ou haute, confiance ≥ 0,85, révision en cause mise en service moins de 120 min avant l'incident, révision visée saine au moins 30 min (`my-api-worker` : en dev seulement, toujours avec approbation) ; instances seulement pour `traffic_overload`, confiance ≥ 0,8 ; restauration seulement pour `configuration_error`, confiance ≥ 0,8, avec une référence de moins de 14 jours dont la configuration en direct s'écarte. Pour tester la restauration : `/valider` (services ouverts), puis passer l'accès de `my-web-app` en interne dans la console et attendre l'alerte de disponibilité. Pour tester le retour arrière : déployer sur `my-web-app` une révision qui renvoie des 5xx et attendre l'alerte.

Configuration : `AUTONOMY_LEVEL` (`L1` ou `L2`, jamais `L3`), `BRIDGE_URL`, `BRIDGE_AUDIENCE`, `APPROVER_SERVICE_ACCOUNT`, `APPROVAL_AUDIENCE`, `WORKFLOWS_REGION` (vides : ni notification ni approbation), `POLICY_DIR` (par défaut : `policies/` de l'image), `LLM_MODEL` (vide = diagnostic désactivé), `LLM_LOCATION`, `LLM_MAX_OUTPUT_TOKENS`, `LLM_DAILY_MAX_CALLS`, `LLM_DAILY_MAX_TOKENS`, `DIAGNOSIS_BUDGET_MS`, `APP_REGION`, `CLOUD_RUN_SERVICES`, `CLOUD_SQL_INSTANCES` (posées par Terraform).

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
