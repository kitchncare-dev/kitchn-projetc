# ADR 0018 : agent SRE (AIOps) sur Google Cloud, architecture d'ensemble

- **Date** : 2026-12-19
- **Statut** : **accepté par le propriétaire le 2026-12-19** (stack et recommandations de robustesse ; langage : **TypeScript**, pour ne pas ajouter de langage au dépôt). Rien n'est encore créé : ni projet, ni ressource, ni code.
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
Cloud Run : service sre-agent (TypeScript, Node 24, compte sre-agent-sa, lecture seule)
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
| Langage | **TypeScript** (Node 24, ESM, strict), comme `apps/api` ; worker léger, sans framework HTTP lourd | **choix du propriétaire (2026-12-19)** : pas de langage de plus ; mêmes outils (oxlint, Vitest), même CI, mêmes règles d'agents ; bibliothèques `@google-cloud/*` et accès à Claude par Vertex AI disponibles en TypeScript |
| Transport des alertes | Pub/Sub avec relances et sujet de rebut | découple Monitoring de l'agent ; une alerte n'est pas perdue si l'agent est arrêté |
| Modèle de langage | Claude via Vertex AI (ADR 0019) | reste dans Google Cloud, facturé sur le compte du projet |
| Orchestration des actions | Cloud Workflows | étapes déclaratives, relances et délais natifs, journal d'exécution, identité séparée de l'agent |
| Opérations longues | Cloud Run Jobs, appelés par un workflow | au-delà du confort d'un workflow |
| État des incidents | **Firestore** (mode natif) | registre indépendant de Cloud SQL : l'agent doit fonctionner **quand la base de l'application est en panne** ; transactions pour l'idempotence |
| Observabilité de l'agent | Cloud Monitoring et Logging, journaux JSON structurés | même outil que l'ADR 0016 |
| Secrets | Secret Manager (s'il en faut ; l'accès à Vertex AI se fait par l'identité du compte de service, sans clé) | règle du dépôt : aucun secret dans le code |
| Construction | Cloud Build et Artifact Registry, ou le pipeline GitHub existant (à trancher, voir plan) | |

### Emplacement : un projet Google Cloud dédié
**Un projet AIOps par environnement** (choix du propriétaire, 2026-12-19) : `kitchn-aiops-dev` (nom proposé), qui surveille `kitchn-dev-515310`, puis `kitchn-aiops-prod`, qui surveille `kitchn-prod-515310`. Chacun héberge son agent, Pub/Sub, Workflows et Firestore.
- **Dev sert seulement à éprouver** les workflows et les Jobs (ils font exactement ce qui est demandé, rien de plus) avant la prod. Une fois les tests terminés, l'agent de dev reste **inactif quelles que soient les alertes** : interrupteur général coupé, canal Pub/Sub retiré des politiques d'alerte de dev, service à zéro instance (aucun coût hors stockage). Il est réactivé seulement pour tester une évolution avant la prod.
- Les droits sur `kitchn-dev-515310` et `kitchn-prod-515310` sont donnés **ressource par ressource** aux comptes de service de ce projet (ADR 0020).
- Une compromission de l'agent ne donne aucun droit d'administration sur les projets de l'application ; son budget et ses quotas sont isolés.

### Robustesse : l'agent ne doit pas tomber avec ce qu'il surveille (recommandations, 2026-12-19)
Objectif du propriétaire : si l'agent tombe aussi, plus personne ne s'occupe de l'infrastructure. Ajouts proposés :
1. **Les canaux humains restent premiers** : e-mail et Telegram reçoivent toujours les alertes en parallèle ; l'agent s'ajoute, ne remplace rien.
2. **Surveillance de l'agent, sans l'agent** : alertes directes (e-mail et Telegram) sur sujet de rebut non vide, message en attente depuis plus de 10 minutes, erreurs du service `sre-agent` et des workflows ; **battement quotidien** (une fausse alerte de test publiée chaque jour, dont le traitement est attendu ; sinon alerte).
3. **Voie déterministe** : une alerte connue déclenche son runbook prévu par une table « politique d'alerte → runbook » du moteur de règles, **sans le modèle**. Le modèle enrichit le diagnostic et traite les cas inconnus. Une panne de Vertex AI ne prive donc pas l'agent de ses remédiations certifiées.
4. **Autre région que l'application** : agent et workflows en `europe-west1` (pas `europe-west9`), Firestore en multi-région `eur3`. Une panne de la région de Paris laisse l'agent diagnostiquer et prévenir.
5. **Aucune dépendance à ce qui est surveillé** : ni le VPC, ni la base, ni Redis de l'application ; le pont Telegram de prod (approbations L2, interrupteur) vit dans le projet AIOps de prod, pas dans le projet de l'application.
6. **Peu de pièces** : pas de serveur toujours allumé (Cloud Run à zéro instance, réveillé par Pub/Sub), pas de base à administrer (Firestore), orchestration sans serveur (Workflows).

### Identifiant d'incident stable
`incident_id` = empreinte de (projet surveillé, identifiant de la politique, identifiant de la condition, ressource, heure de début de l'incident Monitoring). Création **dans une transaction Firestore** « créer si absent » : une notification rejouée, ou deux notifications identiques simultanées, ne créent qu'un incident et ne déclenchent au plus qu'une remédiation.

### Ce que l'agent ne fait jamais
- se connecter à Cloud SQL ou lire les données de l'application ;
- exécuter une commande, une requête ou une expression proposée par le modèle de langage ;
- agir sans passer par le moteur de règles et un workflow du catalogue ;
- lancer une migration, un déploiement ou une modification Terraform.

## Conséquences
- **Nouvelles briques Google Cloud** : Pub/Sub (déjà envisagé par l'ADR 0016), Cloud Workflows, Firestore, Vertex AI, éventuellement Cloud Build et Artifact Registry dans le nouveau projet. Toutes chez le fournisseur actuel : aucun nouveau fournisseur hors Anthropic via Vertex AI (ADR 0019).
- **TypeScript** : aucun nouveau langage. Les règles du dépôt (strict, pas de `any`, oxlint, Vitest) s'appliquent à l'agent ; `CLAUDE.md` devra seulement mentionner le nouveau dossier et ses commandes (réservé à l'humain).
- **Dépôt** : avec TypeScript, recommandé dans ce dépôt, `apps/sre-agent/` (CI, lint, agents et règles communs). À confirmer.
- **Règles du dépôt** : `CLAUDE.md` interdit aux agents de développement d'agir sur Google Cloud et de déployer. L'agent SRE est un **service d'exécution**, distinct de ces agents ; ses droits d'action sur la production sont l'objet de l'ADR 0020 et doivent être acceptés explicitement par le propriétaire. Les agents de développement restent soumis aux interdits actuels (ils écrivent le code de l'agent, ne le déploient pas et ne lui donnent aucun droit).
- **Infrastructure** : tout se décrit en Terraform dans `infra/`, écrit et appliqué par un humain.
- **Coût** : voir le plan, section « Budget » ; à chiffrer sur les pages de tarification avant le lot 1.
