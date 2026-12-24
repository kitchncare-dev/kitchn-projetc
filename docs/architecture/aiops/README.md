# Agent SRE (AIOps) : feuille de route et plan de travail

- **Date** : 2026-12-19
- **Statut** : **en cours**. Lots 1 à 4 appliqués en dev (diagnostic par Gemini, décisions). Lot 5 écrit (2026-12-20) : diagnostics et décisions envoyés sur Telegram, **L2 en dev** validé par le propriétaire (exécution de `rollback_cloud_run` et `scale_cloud_run` par Cloud Workflows, seulement après « Approuver » sur Telegram ; voir ADR 0022, « Mise en œuvre de L2 »). Staging et prod restent en L1. ADR 0018 à 0022 acceptés par le propriétaire (0020 à 0022 le 2026-12-20) :
  - `../decisions/0018-agent-sre-architecture.md` : architecture d'ensemble ;
  - `../decisions/0019-agent-sre-modele-claude-vertex.md` : modèle de langage ;
  - `../decisions/0020-agent-sre-identites-garde-fous.md` : identités, droits, interrupteur ;
  - `../decisions/0021-agent-sre-moteur-regles-runbooks.md` : moteur de règles et runbooks ;
  - `../decisions/0022-agent-sre-autonomie-progressive.md` : niveaux L1, L2, L3 et mise en production.
- **Chantier** : T03 de `../chantiers-techniques.md`.

## Objectif
Un agent qui reçoit un incident, comprend son contexte, identifie une cause probable, choisit une remédiation **autorisée**, la fait exécuter et vérifie le rétablissement du service. Un système de production, pas un assistant conversationnel relié aux API de Google Cloud.

## 1. Architecture cible
```
Infrastructure surveillée (kitchn-dev-515310, puis kitchn-prod-515310)
  Cloud Run : my-api, my-web-app, my-api-worker · Cloud SQL (privé) · Redis · bucket
        │
Cloud Monitoring : politiques d'alerte, métriques, journaux (ADR 0016)
        │  canal Pub/Sub
Pub/Sub : sre-alerts → sre-agent-sub (relances) → sre-alerts-dlq (rebut)
        │
SRE Agent : Cloud Run sre-agent, TypeScript
  collecte du contexte · diagnostic · appel du modèle (Vertex AI : Gemini, puis Claude au lancement)
  · moteur de règles · gestion des incidents
        │  seulement si autorisé
Cloud Workflows : un workflow par runbook
        │
Services de remédiation : Cloud Run (trafic, capacité), Cloud SQL (diagnostic, capacité sur approbation)
        │
Vérification après action : Monitoring, tests de disponibilité, journaux, historique Firestore
```

## 2. Stack retenue (proposée)
| Composant | Choix |
|---|---|
| Infrastructure | Google Cloud, projet dédié (nom proposé `kitchn-aiops`) |
| Hébergement de l'agent | Cloud Run |
| Langage | **TypeScript** (Node 24, ESM, strict), comme l'API : pas de langage de plus (choix du 2026-12-19) |
| Réception des alertes | Pub/Sub |
| Surveillance, journaux | Cloud Monitoring, Cloud Logging |
| Modèle de langage | Vertex AI : **Gemini** jusqu'au lancement (crédit d'essai), puis **Claude Opus 5.5** (`claude-opus-5-5`, Model Garden, mode géré par Google) ; identifiant en configuration (ADR 0019) |
| Orchestration | Cloud Workflows (Cloud Run Jobs pour les opérations longues) |
| État et historique | Firestore |
| Secrets | Secret Manager |
| Identités | IAM, comptes de service |
| Construction | Cloud Build et Artifact Registry, ou le pipeline GitHub existant (à trancher) |
| Conteneur | Docker |

Pas de Kubernetes, pas de service hors Google Cloud, pas de backend supplémentaire.

## 3. Questions à trancher par le propriétaire avant le lot 1
1. ~~Stack~~ : **acceptée le 2026-12-19** (ADR 0018, 0019 et recommandations de robustesse), en **TypeScript**. ADR 0020 à 0022 (droits, moteur de règles, autonomie) : validés par le propriétaire (« je valide ADR 20 et 21 et 22 »).
2. ~~Projet~~ : **tranché le 2026-12-19**, un projet par environnement ; dev sert aux tests des workflows et des Jobs, puis l'agent de dev reste inactif (ADR 0018).
3. ~~Dépôt~~ : **tranché**, `apps/sre-agent/` dans ce dépôt (CI et règles communes), en place depuis le lot 1.
4. ~~Environnement de test des remédiations~~ : **tranché le 2026-12-19**, pas de staging permanent ; dev sert de préproduction, et un **staging temporaire** se crée en quelques clics pour les runbooks que dev ne peut pas tester (PITR, migrations sur gros volume), puis se met en veille ou se supprime (ADR 0023, mise en œuvre proposée).
5. ~~Région du modèle~~ : **tranché le 2026-12-19**, hors UE accepté si aucune donnée d'utilisateur n'est envoyée : métriques et journaux des composants seulement, par liste blanche de champs (ADR 0019).
6. ~~Facturation du modèle~~ : **tranché le 2026-12-19**, **Gemini sur Vertex AI** jusqu'au lancement (payé par le crédit d'essai de Google Cloud), bascule vers Claude un peu avant le lancement, avec un compte de facturation payant (ADR 0019). Plafond par jour dans l'agent.
7. ~~Règles du dépôt~~ : **fait** avec l'accord du propriétaire : section « Agent SRE » de `CLAUDE.md` (dossier, commandes, interdits). Ligne `privacy.ts` mise à jour le 2026-12-22 pour inscrire l'exception du texte d'erreurs masqué (décision du 2026-12-20, ADR 0019).

## 4. Phases

### Phase 0 : fondations Google Cloud et gouvernance (P0, prérequis)
- [x] Créer le projet AIOps (`kitchn-aiops-dev-515310` pour dev).
- [ ] Définir les environnements (dev, staging temporaire de l'ADR 0023, prod) et ce que chacun surveille.
- [x] Régions : agent en `europe-west1`, Firestore en `eur3` (ADR 0018, robustesse) ; modèle : selon disponibilité. *(Terraform écrit, non appliqué)*
- [x] Vérifier la disponibilité du modèle Gemini en Europe (2026-12-20) : aucun Gemini servi en Europe pour ce projet ; point d'accès **global** accepté pour le dev seulement, modèle `gemini-3.8-flash` (ADR 0019).
- [ ] Avant le lancement : compte de facturation payant, Claude activé dans Model Garden, quotas demandés, tests de l'agent rejoués avec Claude.
- [x] *(Terraform écrit, non appliqué : `infra/modules/sre-agent/main.tf`)* Activer les API : `run`, `pubsub`, `workflows`, `aiplatform`, `firestore`, `monitoring`, `logging`, `secretmanager`, `cloudbuild`, `artifactregistry` (`*.googleapis.com`).
- [ ] Demander les quotas Vertex AI.
- [ ] Budget et alertes de facturation (rappel : une alerte de budget **ne plafonne pas** la dépense).
- [ ] Cloud Build et Artifact Registry (si retenus).
- [ ] Conventions de nommage (préfixe `sre-`) et libellés (`app=sre-agent`, `env=…`, `owner=…`).

Livrable : projet prêt, API actives, régions choisies, budget suivi, architecture IAM validée.
Critère : l'environnement peut héberger l'agent et appeler les API nécessaires **sans compte administrateur global**.

### Phase 1 : identités et sécurité (P0, bloquante pour toute action)
- [x] *(Terraform écrit, non appliqué)* Créer `sre-agent-sa` ; `sre-orchestrator-sa` et `sre-remediation-sa` créés **désactivés et sans aucun droit** tant que les ADR 0020 à 0022 ne sont pas acceptés.
- [ ] Rôles personnalisés minimaux et liaisons **sur chaque ressource** autorisée.
- [x] *(Terraform écrit)* Accès Vertex AI et Firestore de `sre-agent-sa`.
- [x] *(Terraform écrit, inactif par défaut : `infra/modules/observability/sre-agent.tf`)* Lecture Monitoring, Logging, Cloud Run et métadonnées Cloud SQL sur les projets surveillés.
- [ ] Droit d'invoquer les workflows, droit d'emprunter `sre-remediation-sa` pour `sre-orchestrator-sa` seulement.
- [ ] Documenter les droits de modification Cloud Run et Cloud SQL (matrice ci-dessous).
- [ ] Journaux d'audit Cloud (Data Access pour Firestore et Workflows).
- [ ] Interrupteur général (trois niveaux, ADR 0020) et procédure d'arrêt d'urgence.

Règle : `sre-agent-sa` n'a **aucun** droit de modification de l'infrastructure.
Livrable : matrice IAM validée et testée.

#### Matrice IAM (proposée)
| Ressource | `sre-agent-sa` | `sre-orchestrator-sa` | `sre-remediation-sa` |
|---|---|---|---|
| Métriques, alertes (projets surveillés) | lecture | — | lecture (vérification) |
| Journaux (projets surveillés) | lecture | — | — |
| Services Cloud Run `my-api`, `my-web-app` | lecture | — | bascule du trafic, capacité |
| Service `my-api-worker` | lecture | — | bascule du trafic, en dev seulement (2026-12-23, Terraform à appliquer) |
| Job `my-api-migrate` | lecture | — | — |
| Instance Cloud SQL | lecture des métadonnées | — | changement de palier (si `cloud_sql_scale` accepté) |
| Vertex AI (projet AIOps) | appel du modèle | — | — |
| Firestore (projet AIOps) | lecture, écriture | écriture des exécutions | — |
| Workflows du catalogue | invoquer | exécuter | — |
| `sre-remediation-sa` | — | emprunter l'identité | — |

### Phase 2 : chaîne d'alertes (P0, ingestion)
| Ressource | Nom |
|---|---|
| Sujet Pub/Sub | `sre-alerts` |
| Abonnement | `sre-agent-sub` (push OIDC vers `sre-agent`) |
| Sujet de rebut | `sre-alerts-dlq` |
| Service Cloud Run | `sre-agent` |
| Canal Monitoring | `sre-pubsub-channel` |

- [x] *(Terraform écrit)* Sujet, abonnement, rebut (5 tentatives, accusé 120 s depuis le lot 3), battement toutes les 6 h par Cloud Scheduler, alertes de surveillance de l'agent par e-mail.
- [x] *(Terraform écrit, inactif par défaut, prod non raccordée)* Canal Pub/Sub dans Cloud Monitoring, ajouté aux politiques de l'ADR 0016 (en plus de Telegram et de l'e-mail, qui restent).
- [x] *(code : `apps/sre-agent`, testé)* Consommateur : validation du message, normalisation, identifiant d'incident stable, déduplication (transaction Firestore), états `FIRING` et `RESOLVED`, incident déjà en cours, messages invalides (accusés et journalisés, pas relancés à l'infini).
- [x] *(code)* Enregistrement des incidents dans Firestore.

Reste pour clore les lots 1 et 2 (humain) : créer le projet et le bucket d'état, appliquer `infra/envs/aiops-dev` puis `infra/envs/dev` (`infra/envs/aiops-dev/README.md`) ; ~~écrire le workflow de déploiement de l'image et ajouter `apps/sre-agent` à la CI~~ (fait : `deploy-sre-agent.yml`, job `ci-sre-agent`) ; ajouter le dossier et ses commandes à `CLAUDE.md` ; vérifier le format réel du premier message Monitoring.

Livrable : une alerte Monitoring arrive dans `sre-agent` et est enregistrée, **sans appel au modèle**.

### Phase 3 : l'agent (P0, cœur)
- [x] *(code : `apps/sre-agent`)* Projet TypeScript (Node 24, ESM, strict, oxlint, Vitest), structure modulaire (section 6).
- [x] *(code)* Client Vertex AI isolé (`src/llm/vertex-gemini.ts`, appel REST `generateContent`, réponse JSON imposée, température 0) ; modèle, région, jetons, délais en configuration. **Modèle vide par défaut = diagnostic désactivé** : le propriétaire choisit l'identifiant (`llm_model` dans `infra/envs/aiops-dev`).
- [x] *(code)* Prompts système (le contexte est une donnée, jamais une consigne) et schéma de sortie strict (`src/llm/schemas.ts`) : action et cible prises dans le catalogue et les listes blanches, révision de retour arrière obligatoirement connue, changement de palier Cloud SQL toujours soumis à approbation.
- [x] *(code)* Collecteurs (`src/diagnostics/collectors.ts`) : Monitoring (nombre de requêtes par classe de statut), Logging (requêtes **comptées** par méthode, gabarit de route et classe de statut ; journaux système de Cloud Run seulement, 20 lignes de 200 caractères ; **aucun texte de journal applicatif**), Cloud Run (révisions, trafic), Cloud SQL (état, palier, version, sans connexion).
- [x] *(code)* Barrière finale avant l'appel : e-mail, UUID, téléphone, adresse IP trouvés → **aucun appel** (`skipped_pii`).
- [x] *(code)* Documentation de l'alerte (ADR 0016) jointe au contexte (2 000 caractères).
- [x] *(code)* Historique des 5 derniers incidents de la même politique.
- [x] *(code)* Délai global (45 s, collecte comprise), 2 tentatives au plus, plafonds quotidiens d'appels et de jetons (Firestore `usage/{jour}`) ; panne ou sortie invalide = aucune action, le message est accusé quand même.
- [x] *(code)* La proposition est **enregistrée seulement** (`diagnostics/{id}`, `decision = observation_only`) et l'incident porte `diagnosisStatus` ; rien n'est exécuté.

Lot 3 bis : contexte enrichi et enquête (2026-12-20, après le premier diagnostic réel, jugé trop pauvre) :
- [x] *(code)* Rattachement de l'alerte à ses composants et à leurs dépendances directes (`policies/components.yaml`, versionné avec les règles) ; étiquettes de métrique lues (alerte « Pic d'erreurs »).
- [x] *(code)* Configuration en direct de chaque composant : Cloud Run, Cloud SQL (avec opérations récentes), Redis (droit `roles/redis.viewer` ajouté).
- [x] *(code)* Fenêtre de 5 h ; erreurs de l'application (WARNING et plus, ou `stderr` depuis le 2026-12-23, 50 groupes) **masquées** (ADR 0019, décision du 2026-12-20) ; contrôle final gardé.
- [x] *(code)* Outils d'enquête en lecture seule par appel de fonctions, 6 appels au plus, paramètres en listes fermées (ADR 0021).
- [x] *(Terraform écrit)* Budget du diagnostic porté à 90 s en dev (`diagnosis_budget_ms`).
- [ ] *(humain)* Appliquer Terraform (`infra/envs/dev` pour le droit Redis, `infra/envs/aiops-dev` pour le budget), puis rejouer une alerte de test et lire `diagnosis_recorded` (`toolCalls`, `contextGaps`). Le format de l'appel de fonctions de Gemini (signatures de raisonnement renvoyées telles quelles, mode `NONE` pour la réponse finale) n'est pas encore vérifié par un appel réel.

Lot 3 clos : modèle `gemini-3.8-flash` (point d'accès global, dev) choisi et appliqué, diagnostics reçus sur Telegram. Modèle de la prod : Gemini jusqu'au lancement, puis Claude sur Vertex AI (ADR 0019) ; la région du point d'accès de la prod se décide avec cette bascule. Historique : restait alors à vérifier le premier appel réel (le format de requête a été relu dans les types du SDK `@google/genai`, pas par un appel) ; la remise des diagnostics sur Telegram passe par `ops/` (réservé à l'humain).

Entrée du modèle :
```json
{
  "incident_id": "INC-…",
  "service": "my-api",
  "environment": "prod",
  "alert": "high_error_rate",
  "alert_documentation": "…",
  "metrics": {},
  "logs": [],
  "recent_deployments": [],
  "incident_history": [],
  "available_runbooks": []
}
```
Sortie (validée par schéma, `confidence` n'autorise jamais rien seule) :
```json
{
  "diagnosis": "deployment_regression",
  "severity": "critical",
  "confidence": 0.96,
  "action": "rollback_cloud_run",
  "target": "my-api",
  "parameters": { "revision": "my-api-00042-abc" },
  "requires_approval": false,
  "reasoning_summary": "Hausse des erreurs 5xx juste après la révision 00043."
}
```
Livrable : l'agent diagnostique et propose, **sans exécuter**.

### Phase 4 : moteur de règles et catalogue (P0, sécurité des décisions)
- [x] *(code : `apps/sre-agent/src/policy/engine.ts`, testé)* Moteur pur, sans modèle ni réseau : les onze vérifications de l'ADR 0021 dans l'ordre, le premier refus l'emporte, la règle et la raison sont enregistrées. Réponses : `refused`, `needs_approval`, `allowed` (plus `no_action` et `escalate`, toujours permis). Toute erreur interne = refus (`engine_error`).
- [x] *(code)* Règles versionnées dans `apps/sre-agent/policies/` : `actions.yaml` (catalogue, niveau certifié, approbation, cas prévus, seuil de confiance), `permissions.yaml` (cibles et niveau par environnement), `thresholds.yaml` (bornes, carence, limites, disjoncteur, expiration des approbations). Lues et validées au démarrage : un fichier invalide arrête le service. Empreinte du contenu jointe à chaque décision et contenu enregistré dans `policies/{version}`.
- [x] *(code)* Préconditions lues, jamais fournies par le modèle : retour arrière (révision visée prête, plus ancienne, ayant servi au moins 30 min ; incident ouvert dans les 2 h qui suivent la mise en service de la révision actuelle ; deux retours arrière de suite sur un service = approbation) ; palier Cloud SQL (instance prête, seulement à la hausse, deux crans au plus, toujours approuvé) ; capacité (service lu).
- [x] *(code)* Retour arrière de `my-api` toujours soumis à approbation (`approval_targets`) : l'agent ne sait pas encore vérifier si le dernier déploiement contient une migration.
- [x] *(code)* Carence par cible, une action par cible et par heure, six par jour ; action déjà en cours (incident ou cible) ; réservation en transaction Firestore (`actions/{incident-runbook}`, verrou `locks/{cible}` avec expiration) : une alerte rejouée ne réserve jamais une seconde action.
- [x] *(code)* Disjoncteur (`control/circuit_breaker`) : ouvert par l'agent après 3 échecs de remédiation en 6 h, **réarmé seulement par un humain** (console Firestore : `open = false`, `resetAt` = maintenant). Absent = fermé ; illisible = ouvert. Interrupteur absent ou illisible = activé.
- [x] *(code)* Niveau effectif = le plus bas entre la configuration (`AUTONOMY_LEVEL`, figée à L1), `permissions.yaml` et la certification du runbook. Tout est en **L1** : chaque proposition est refusée (`kill_switch` ou `autonomy_level`) et la décision porte aussi `simulated`, ce que les autres règles auraient décidé, pour juger l'agent avant L2.
- [ ] Réarmement du disjoncteur et bascule de l'interrupteur par le pont Telegram (`ops/`, humain).

Décision enregistrée avec le diagnostic (`diagnostics/{id}.decision`) : `outcome`, `rule`, `reason`, `effectiveLevel`, `policyVersion`, `simulated`, `actionId` ; résultat repris sur l'incident (`decisionOutcome`) et dans le journal `diagnosis_recorded`.

Livrable : le moteur accepte ou refuse une proposition du modèle de façon indépendante, avec la raison.

### Phase 5 : workflows et exécution (P1, remédiation)
- [x] `sre-cloud-run-rollback`, `sre-cloud-run-scale`, `sre-cloud-run-restore`.
- [ ] *(Terraform écrit le 2026-12-24, non appliqué, jamais exécuté)* `sre-cloud-run-restart`, `sre-cloud-run-job`, `sre-cloud-sql-scale` ; droits : module `sre-remediation`. À appliquer : `infra/envs/dev`, puis `infra/envs/aiops-dev`, puis un essai de chaque runbook.
- [ ] Retour automatique à la capacité précédente après `scale_cloud_run` et `limit_cloud_run_instances`.
- [ ] Connecteurs Google Cloud, comptes d'exécution, préconditions revérifiées, relances, délais, conditions d'arrêt.
- [ ] Retour du résultat à l'agent, journalisation de chaque opération.

Règle : aucun workflow n'accepte de commande ou d'expression libre.
Livrable : première remédiation réelle et contrôlée hors production.

### Phase 6 : vérification, mémoire, observabilité (P1, fiabilité)
Collections Firestore :
```
incidents/{incident_id}
diagnostics/{diagnostic_id}
actions/{action_id}
policies/{policy_version}
runbook_executions/{execution_id}
control/kill_switch
```
Firestore est le **registre opérationnel** des incidents, pas une mémoire conversationnelle.

- [ ] Enregistrer diagnostics, actions, versions des règles.
- [x] *(code : `apps/sre-agent/src/verification/`, 2026-12-22, testé ; à appliquer en dev : job `sre-verify`)* Vérification après action : changement en place sur la cible, incident résolu sans réouverture pendant la **fenêtre de stabilisation**, part de 5xx sous le seuil (tests de disponibilité lus à travers l'état de l'incident). Règles : ADR 0021, « Vérification après action » ; seuils : `policies/thresholds.yaml`, bloc `verification`.
- [x] *(même lot)* Échec de remédiation détecté (`verification_failed`, compté par le disjoncteur), aucune nouvelle action automatique, escalade humaine (Telegram).
- [ ] Tableau de bord de l'agent : incidents traités, temps de diagnostic, temps de rétablissement, taux de réussite, actions refusées par le moteur, coût du modèle, erreurs du worker et des workflows.

Livrable : historique complet et preuve du rétablissement.

### Phase 7 : tests et mise en production (P1)
- [ ] Tests unitaires, d'intégration Google Cloud, du format de sortie du modèle, de refus du moteur, de droits IAM, de doublons Pub/Sub, de panne Vertex AI, de panne Workflows, de remédiation hors production, de non-régression.
- [ ] Scénarios simulés et négatifs de l'ADR 0022.
- [ ] Déploiement progressif : L1, puis L2, puis L3 sur peu de runbooks.

## 5. Lots
| Lot | Phases | Résultat |
|---|---|---|
| 1 | 0 + 1 | Infrastructure et sécurité prêtes |
| 2 | 2 | Alertes reçues par l'agent |
| 3 | 3 | Diagnostic par le modèle |
| 4 | 4 | Décisions contrôlées |
| 5 | 5 | Premières remédiations |
| 6 | 6 | Vérification et audit |
| 7 | 7 | Production et autonomie |

Les lots se font dans l'ordre ; chacun se termine par ses critères avant le suivant.

## 6. Structure du code proposée
```
apps/sre-agent/               (recommandé ; dépôt séparé possible)
├── src/
│   ├── main.ts
│   ├── ingestion/            pubsub-handler.ts, event-parser.ts
│   ├── diagnostics/          monitoring.ts, logging.ts, cloud-run.ts, cloud-sql.ts, field-allowlist.ts
│   ├── llm/                  vertex-client.ts, prompts.ts, schemas.ts (Zod)
│   ├── policy/               engine.ts, rules.ts, validation.ts, alert-runbook-map.ts
│   ├── orchestration/        workflows-client.ts, runbook-registry.ts
│   ├── runbooks/
│   ├── incidents/            repository.ts, state-machine.ts
│   ├── verification/         recovery-check.ts
│   └── observability/
├── workflows/                cloud-run-rollback.yaml, cloud-run-scale.yaml, cloud-sql-diagnostic.yaml, cloud-sql-scale.yaml
├── policies/                 actions.yaml, permissions.yaml, thresholds.yaml
├── config/                   dev.yaml, staging.yaml, prod.yaml
├── test/                     unit/, integration/, scenarios/
├── Dockerfile
├── package.json, tsconfig.json
└── README.md
```
L'infrastructure (comptes, Pub/Sub, Workflows, Firestore, Cloud Run) se décrit dans `infra/` (Terraform du dépôt), écrit et appliqué par un humain, et non dans un dossier `infrastructure/` propre à l'agent.

## 7. MVP : deux cas d'usage
**Cas 1 : Cloud Run, régression après déploiement** (`my-api` ou `my-web-app`)
1. Monitoring détecte une hausse des erreurs 5xx (alerte « Erreurs serveur » de l'ADR 0016).
2. L'agent récupère métriques, journaux et révisions récentes.
3. Le modèle identifie une régression probable liée au dernier déploiement.
4. Le moteur vérifie les conditions (dont les migrations, ADR 0021).
5. Le workflow renvoie le trafic vers la révision précédente saine.
6. L'agent vérifie le retour à la normale.

**Cas 2 : Cloud SQL, saturation des connexions**
1. Monitoring détecte une saturation (alerte « Base saturée »).
2. L'agent récupère métriques et journaux.
3. Le modèle analyse les causes probables (montée en instances de l'API ou du worker, requêtes longues, palier trop petit).
4. L'agent nomme les services probablement responsables.
5. Le moteur n'autorise que les opérations prévues.
6. Action automatique (diagnostic, éventuellement `scale_cloud_run` vers le bas) ou escalade humaine.

Ces deux cas éprouvent toute la chaîne.

## 8. Critères de réussite
Voir l'ADR 0022 (audit à 100 %, rien hors catalogue, rejeu sans double action, refus faute de contexte, aucune action par défaut sur erreur du modèle, interrupteur indépendant, vérification systématique, coûts mesurés).

## 9. Budget et pilotage des coûts
À prévoir : consommation du modèle sur Vertex AI ; Cloud Run ; Pub/Sub ; Cloud Workflows ; Firestore ; Logging et Monitoring ; Artifact Registry.
- **Tarif du modèle** : la feuille de route d'origine cite 4 $ par million de jetons en entrée et 20 $ en sortie (point d'accès global, tarif différent en multi-région) ; **à vérifier** sur la page de tarification Vertex AI avant le lot 3.
- Budget dédié au projet AIOps, alertes de consommation, et **plafond appliqué par l'agent** (jetons par incident et par jour), car une alerte de budget ne coupe rien.

## 10. Suivi
| Domaine | Tâche | État |
|---|---|---|
| Décisions | Valider les ADR 0018 à 0022 et les questions de la section 3 | fait (2026-12-19 et 2026-12-20) |
| Fondations | Préparer le projet AIOps | fait en dev (lot 1, `kitchn-aiops-dev-515310`) |
| Fondations | Activer les API et choisir les régions | fait en dev (lot 1) |
| Fondations | Configurer Vertex AI (Gemini, puis Claude Opus 5.5 au lancement) | Gemini fait en dev (lot 3) ; Claude à faire avant le lancement |
| Sécurité | Créer les comptes de service et rôles IAM | fait en dev pour les lots 1 à 4 (lecture seule) |
| Sécurité | Interrupteur général et audit | interrupteur lu par le moteur de règles (lot 4) ; bascule depuis Telegram et journaux d'audit Cloud à faire |
| Alertes | Sujets et abonnement Pub/Sub | fait en dev (lot 2) |
| Alertes | Consommateur d'alertes | fait en dev (lot 2) |
| Agent | Worker TypeScript | fait en dev (lot 3) |
| Agent | Collecteurs Monitoring et Logging (avec masquage) | fait en dev (lots 3 et 3 bis) |
| Agent | Intégration du modèle et schémas de réponse | fait en dev (lot 3) |
| Décision | Moteur de règles | fait en dev (lot 4) |
| Décision | Catalogue de runbooks | règles faites en dev (lot 4) ; workflows : voir « Exécution » |
| Exécution | Workflows Cloud Run | écrits (lot 5) : retour arrière, instances et restauration de la configuration de référence (2026-12-21, fiche ADR 0021 à valider), après approbation Telegram ; à appliquer et tester en dev |
| Exécution | Mode maintenance | écrit (2026-12-21) : posé par `/shutdown`, levé par `/start_all` ; alertes sans diagnostic ni relais, aucune action |
| Exécution | Notification et approbation sur Telegram | écrites (lot 5) : pont `/sre/notify`, agent `/approvals` et `/control` |
| Exécution | Workflows Cloud SQL | à faire |
| Observabilité | Registre Firestore | fait en dev (incidents, diagnostics et décisions, lots 2 à 4) |
| Observabilité | Vérification après action | écrite (2026-12-22) : top `sre-verify` toutes les 5 min, verdict par le code (changement en place, incident stable 10 min, 5xx sous 5 %), rechute détectée même sous un nouvel incident, échéance 60 min, escalade Telegram ; à appliquer et tester en dev |
| Observabilité | Tableau de bord de l'agent | à faire |
| Validation | Tests hors production | à faire |
| Production | Premières remédiations (L2 puis L3) | à faire |

Répartition : le Terraform (`infra/`), le pont Telegram (`ops/`), la CI (`.github/`) et `CLAUDE.md` sont faits par un humain ; le code TypeScript de l'agent, ses tests, `policies/` et `workflows/` peuvent être écrits par les agents de développement, par issues, une fois les ADR acceptés.
