# ADR 0018 : agent SRE (AIOps) sur Google Cloud, architecture d'ensemble

- **Date** : 2026-12-19
- **Statut** : **proposé**, à valider par le propriétaire. Rien n'est créé : ni projet, ni ressource, ni code.
- **Remplace** : la section « Temps 3 : agent administrateur (orientation, pas décidé) » de `0016-observabilite-cloud-monitoring.md` (chaîne Pub/Sub → pont Telegram → GitHub Actions). Le reste de l'ADR 0016 (collecte, tableau de bord, alertes) reste valable et sert d'entrée à l'agent.
- **ADR liés** : 0019 (modèle de langage), 0020 (identités et garde-fous), 0021 (moteur de règles et runbooks), 0022 (autonomie progressive).
- **Plan de travail** : `../aiops/README.md`.

## Contexte
L'ADR 0016 a mis en place les métriques, le tableau de bord et les alertes (Telegram et e-mail). Une alerte est aujourd'hui lue par un humain, qui diagnostique et corrige à la main.
Le propriétaire veut un **agent SRE** hébergé dans Google Cloud qui reçoit une alerte, rassemble le contexte (métriques, journaux, déploiements récents), propose un diagnostic avec un modèle de langage, choisit une remédiation **dans un catalogue fermé**, la fait exécuter sous contrôle et vérifie le rétablissement.
Il s'agit d'un système de production, pas d'un assistant conversationnel branché sur les API de Google Cloud.

Ce qui existe et compte ici :
- projets `kitchn-dev-515310` et `kitchn-prod-515310`, région `europe-west9` (Paris) ;
- services Cloud Run `my-api`, `my-web-app`, `my-api-worker` (1 instance au plus), Job `my-api-migrate` ;
- Cloud SQL PostgreSQL 16 sur **réseau privé**, sans IP publique, `db-f1-micro` ; Memorystore Redis ; bucket de fichiers ;
- alertes Cloud Monitoring de l'ADR 0016, avec une documentation Markdown par politique (cause probable, premières vérifications) ;
- pont Telegram (`ops/telegram-bridge`, projet dev) qui notifie le propriétaire et sait éteindre ou rallumer l'environnement dev.

## Décision proposée

### Chaîne de traitement
```
Cloud Monitoring (politiques d'alerte de l'ADR 0016)
   │  canal de notification Pub/Sub
   ▼
Pub/Sub : sujet sre-alerts ── abonnement sre-agent-sub (push, OIDC) ── sujet de rebut sre-alerts-dlq
   ▼
Cloud Run : service sre-agent (Python, compte sre-agent-sa, lecture seule)
   ├─ ingestion : validation, identifiant d'incident stable, déduplication, FIRING / RESOLVED
   ├─ diagnostic : Monitoring, Logging, Cloud Run, Cloud SQL (lectures d'API, jamais de connexion à la base)
   ├─ modèle de langage : Claude sur Vertex AI (ADR 0019), réponse JSON validée par schéma
   ├─ moteur de règles : indépendant du modèle (ADR 0021)
   └─ registre : Firestore (incidents, diagnostics, actions, versions des règles)
   ▼  seulement si le moteur de règles l'autorise
Cloud Workflows : un workflow par runbook (compte sre-orchestrator-sa pour lancer, sre-remediation-sa pour agir)
   ▼
Services visés : Cloud Run (bascule du trafic, capacité), Cloud SQL (diagnostic, capacité sur approbation)
   ▼
Vérification après action : métriques, tests de disponibilité, journaux, fenêtre de stabilisation ; sinon escalade humaine
```

### Choix structurants
| Domaine | Choix | Raison |
|---|---|---|
| Hébergement de l'agent | Cloud Run (service `sre-agent`) | déjà utilisé, mise à l'échelle à zéro, pas de Kubernetes |
| Langage | **Python** (worker léger ; FastAPI seulement si des points d'entrée HTTP internes le justifient) | bibliothèques Google Cloud et Vertex AI les plus complètes ; **nouveau langage dans le dépôt**, voir « Conséquences » |
| Transport des alertes | Pub/Sub avec relances et sujet de rebut | découple Monitoring de l'agent ; une alerte n'est pas perdue si l'agent est arrêté |
| Modèle de langage | Claude via Vertex AI (ADR 0019) | reste dans Google Cloud, facturé sur le compte du projet |
| Orchestration des actions | Cloud Workflows | étapes déclaratives, relances et délais natifs, journal d'exécution, identité séparée de l'agent |
| Opérations longues | Cloud Run Jobs, appelés par un workflow | au-delà du confort d'un workflow |
| État des incidents | **Firestore** (mode natif) | registre indépendant de Cloud SQL : l'agent doit fonctionner **quand la base de l'application est en panne** ; transactions pour l'idempotence |
| Observabilité de l'agent | Cloud Monitoring et Logging, journaux JSON structurés | même outil que l'ADR 0016 |
| Secrets | Secret Manager (s'il en faut ; l'accès à Vertex AI se fait par l'identité du compte de service, sans clé) | règle du dépôt : aucun secret dans le code |
| Construction | Cloud Build et Artifact Registry, ou le pipeline GitHub existant (à trancher, voir plan) | |

### Emplacement : un projet Google Cloud dédié
Un projet séparé (nom proposé : `kitchn-aiops`, un seul projet pour surveiller dev puis prod, ou un par environnement, à trancher) héberge l'agent, Pub/Sub, Workflows et Firestore.
- Les droits sur `kitchn-dev-515310` et `kitchn-prod-515310` sont donnés **ressource par ressource** aux comptes de service de ce projet (ADR 0020).
- Une compromission de l'agent ne donne aucun droit d'administration sur les projets de l'application ; son budget et ses quotas sont isolés.

### Identifiant d'incident stable
`incident_id` = empreinte de (projet surveillé, identifiant de la politique, identifiant de la condition, ressource, heure de début de l'incident Monitoring). Création **dans une transaction Firestore** « créer si absent » : une notification rejouée, ou deux notifications identiques simultanées, ne créent qu'un incident et ne déclenchent au plus qu'une remédiation.

### Ce que l'agent ne fait jamais
- se connecter à Cloud SQL ou lire les données de l'application ;
- exécuter une commande, une requête ou une expression proposée par le modèle de langage ;
- agir sans passer par le moteur de règles et un workflow du catalogue ;
- lancer une migration, un déploiement ou une modification Terraform.

## Conséquences
- **Nouvelles briques Google Cloud** : Pub/Sub (déjà envisagé par l'ADR 0016), Cloud Workflows, Firestore, Vertex AI, éventuellement Cloud Build et Artifact Registry dans le nouveau projet. Toutes chez le fournisseur actuel : aucun nouveau fournisseur hors Anthropic via Vertex AI (ADR 0019).
- **Python** : nouveau langage. Il faudra des règles propres (version, `ruff`, `mypy` strict, `pytest`), une CI dédiée et une mise à jour de `CLAUDE.md` (stack, commandes, interdits). `CLAUDE.md` et `.github/` sont réservés à l'humain.
- **Dépôt** : dossier `apps/sre-agent/` du dépôt actuel ou dépôt séparé `aiops-sre` (structure proposée dans le plan). À trancher.
- **Règles du dépôt** : `CLAUDE.md` interdit aux agents de développement d'agir sur Google Cloud et de déployer. L'agent SRE est un **service d'exécution**, distinct de ces agents ; ses droits d'action sur la production sont l'objet de l'ADR 0020 et doivent être acceptés explicitement par le propriétaire. Les agents de développement restent soumis aux interdits actuels (ils écrivent le code de l'agent, ne le déploient pas et ne lui donnent aucun droit).
- **Infrastructure** : tout se décrit en Terraform dans `infra/`, écrit et appliqué par un humain.
- **Coût** : voir le plan, section « Budget » ; à chiffrer sur les pages de tarification avant le lot 1.
