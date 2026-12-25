# ADR 0021 : agent SRE, moteur de règles et catalogue de runbooks

- **Date** : 2026-12-19
- **Statut** : **accepté par le propriétaire le 2026-12-20**. Moteur et règles écrits (lot 4) : `apps/sre-agent/src/policy/` et `apps/sre-agent/policies/*.yaml`. Workflows en place en dev depuis le lot 5 (exécution après approbation, L2). Liste à jour des runbooks et des alertes couvertes : `../aiops/guide.md`.
- **ADR liés** : 0018, 0019, 0020, 0022.

## Contexte
Le modèle de langage propose ; il ne doit jamais décider seul. Il faut un composant **déterministe**, testable et versionné qui accepte ou refuse chaque proposition, et une liste fermée d'actions, chacune décrite, bornée et vérifiable.

## Décision proposée

### Moteur de règles (`apps/sre-agent/src/policy/`)
Code TypeScript pur, **sans appel au modèle**, entièrement couvert par des tests unitaires. Pour chaque proposition, il répond dans l'ordre (le premier refus l'emporte, la raison est enregistrée) :
1. L'interrupteur général est-il coupé ? (ADR 0020)
2. Le niveau d'autonomie de l'environnement permet-il une action ? (ADR 0022)
3. L'action est-elle un runbook du catalogue, **certifié** pour ce niveau ?
4. La cible est-elle dans la liste des ressources autorisées pour ce runbook ?
5. Les paramètres respectent-ils le schéma et les limites du runbook ?
6. La gravité et le diagnostic correspondent-ils à un cas prévu pour ce runbook ?
7. La confiance atteint-elle le **seuil minimal du runbook** ? (condition nécessaire, jamais suffisante)
8. Les préconditions sont-elles réunies (vérifiées par des lectures, pas par le modèle) ?
9. Le délai de carence et les limites de fréquence sont-ils respectés ?
10. Une action est-elle déjà en cours pour cet incident ou ce service (idempotence, verrou Firestore) ?
11. L'action demande-t-elle une approbation humaine (par le runbook ou par le niveau) ?

Résultat : `refused(reason)`, `needs_approval`, ou `allowed`. **Une erreur interne du moteur = refus.**

Disjoncteur : après K échecs de remédiation (ou vérifications négatives) en une période, le moteur refuse toute action automatique jusqu'à réarmement humain.

### Fichiers de règles, versionnés dans Git
- `policies/actions.yaml` : catalogue (ci-dessous) ;
- `policies/permissions.yaml` : projets et ressources autorisés, par environnement et par runbook ;
- `policies/thresholds.yaml` : seuils de confiance, limites, délais de carence, fenêtres de stabilisation.
Toute modification passe par une PR relue par un humain. La version (empreinte Git) appliquée est enregistrée avec chaque décision (collection `policies`).

### Fiche d'un runbook
Chaque runbook décrit : identifiant ; description ; services concernés ; droits nécessaires (renvoi à la matrice IAM) ; paramètres autorisés et leur schéma ; préconditions ; limites ; délai ; relances ; conditions d'arrêt ; vérification après action ; stratégie de retour arrière ; niveau minimal d'autonomie et approbation.

### Catalogue initial, adapté à nos services
| Runbook | Description | Cibles | Mode proposé |
|---|---|---|---|
| `cloud_run_diagnostic` | Révisions, répartition du trafic, instances, erreurs et latence récentes, journaux d'erreur | `my-api`, `my-web-app`, `my-api-worker` | automatique (lecture) |
| `rollback_cloud_run` | Renvoyer 100 % du trafic vers la **révision précédente saine** (pas de reconstruction ni de redéploiement) | `my-api`, `my-web-app` ; `my-api-worker` en dev seulement, toujours avec approbation (2026-12-23) | automatique sous conditions |
| `scale_cloud_run` | Relever le minimum ou le maximum d'instances, dans des bornes fixes, avec retour automatique après la fenêtre | `my-api`, `my-web-app` | automatique sous limites |
| `cloud_sql_diagnostic` | CPU, mémoire, disque, connexions, état, opérations en cours (API d'administration, **sans connexion à la base**) | instance de l'environnement | automatique (lecture) |
| `cloud_sql_scale` | Changer le palier de l'instance | instance de l'environnement | **approbation humaine** (redémarrage de l'instance, coût) |
| `restore_cloud_run_config` | Remettre l'accès public (ingress) et le nombre d'instances à la **dernière configuration validée** (fiche ci-dessous, 2026-12-21) | `my-api`, `my-web-app` | **approbation humaine**, toujours |
| `restart_cloud_run` | Redémarrer un service bloqué : révision identique (même image, mêmes réglages) (2026-12-24) | `my-api-worker`, dev seulement | **approbation humaine**, toujours |
| `limit_cloud_run_instances` | Baisser le nombre maximal d'instances quand les connexions saturent la base (2026-12-24) | `my-api`, dev seulement | **approbation humaine**, toujours |
| `run_cloud_run_job` | Relancer un job planifié, sans aucun paramètre (2026-12-24) | `file-scanner-signatures`, dev seulement | **approbation humaine**, toujours |
| `feature_flag_disable` | Couper une fonctionnalité | — | **reporté** : le projet n'a pas de mécanisme de feature flags |
| `escalate` | Pas d'action : prévenir un humain avec le diagnostic | — | toujours permis |

Préconditions propres à `rollback_cloud_run` :
- la hausse d'erreurs commence **après** la mise en service de la révision actuelle (fenêtre fixée en configuration) ;
- la révision précédente a servi du trafic sans alerte pendant une durée minimale ;
- **migrations** : le dernier déploiement de `my-api` ne contient pas de migration, ou la règle « ajouter avant de supprimer » (`CLAUDE.md`) garantit que la révision précédente fonctionne sur le schéma actuel. Si un doute existe (migration de suppression, de renommage), le runbook exige une approbation ;
- jamais deux retours arrière de suite sur un même service sans humain ;
- une révision qui n'a jamais reçu de trafic (échec au démarrage pendant le déploiement) ne se ramène pas en arrière : la révision saine sert déjà, la proposition est refusée (`revision_is_current`). Il faut corriger et redéployer.

Cas d'incidents et réponse attendue :
| Incident | Action | Mode |
|---|---|---|
| Erreurs après déploiement | `rollback_cloud_run` | automatique sous conditions |
| Surcharge Cloud Run | `scale_cloud_run` | automatique sous limites |
| Problème Cloud SQL | `cloud_sql_diagnostic` | automatique |
| Saturation Cloud SQL | `cloud_sql_scale` | approbation |
| Incident de droits (IAM) | diagnostic seulement | humain |
| Worker ou balayages arrêtés | en dev, `restart_cloud_run`, ou `rollback_cloud_run` si la cause est une régression de déploiement ; ailleurs, diagnostic seulement | approbation |
| Connexions à la base épuisées | en dev, `limit_cloud_run_instances` ou `cloud_sql_scale` | approbation |
| Signatures antivirus en échec ou périmées | en dev, `run_cloud_run_job` | approbation |
| Migration échouée | diagnostic seulement (issue des exécutions du job) : une migration ne se rejoue jamais seule | humain |
| Redis presque plein | diagnostic (mémoire utilisée, état du worker) ; si le worker est arrêté, `restart_cloud_run` | approbation |
| Configuration d'un service modifiée (accès coupé, instances) | `restore_cloud_run_config` | approbation |

### Fiche du runbook `restore_cloud_run_config` (proposée le 2026-12-21, à valider par le propriétaire)
Demandée par le propriétaire : « un runbook pour restaurer la dernière configuration validée comme OK ». Elle évite d'escalader un incident dont la cause est identifiée (exemple réel : accès de `my-web-app` resté en `INTERNAL_ONLY`).

| Rubrique | Contenu |
|---|---|
| Identifiant | `restore_cloud_run_config` ; workflow `sre-cloud-run-restore` |
| Description | Remet `ingress`, `minInstanceCount` et `maxInstanceCount` d'un service à sa configuration de référence. Rien d'autre (image, variables, révision, compte) n'est touché. |
| Services | `my-api`, `my-web-app` (`permissions.yaml`, liste `TARGETS` du workflow). Jamais le worker. |
| Droits | `sre-remediation-sa` : rôle `sreRemediationCloudRun` déjà accordé (`run.services.get` / `update`) ; aucun droit nouveau. |
| Paramètres | **Aucun du modèle** (`parameters: {}`, schéma strict). Les valeurs transmises au workflow sont celles de la référence enregistrée, relue par l'agent au moment de décider. |
| Référence | Collection `baselines/{service}` : `ingress`, `minInstances`, `maxInstances`, `capturedAt`, `by`. Seul le propriétaire fixe une **nouvelle** configuration (`/valider` sur Telegram). La capture automatique (battement, toutes les 6 h, hors maintenance) ne remplace jamais une référence existante par une configuration différente : elle la reconfirme (date) si le service y est conforme, sinon elle la laisse (une panne qui dure ne devient pas la référence). Sans référence, elle en crée une seulement si aucun incident n'est en cours. |
| Préconditions | Référence présente et de moins de 14 jours ; configuration en direct lue ; au moins un champ s'en écarte ; `minInstances` de la référence ≤ 3 (même borne que `scale_cloud_run`). Diagnostic `configuration_error`, gravité critique, haute ou moyenne, confiance ≥ 0,8. |
| Limites | Carence 30 min par cible ; limites communes (1 action par cible et par heure, 6 par jour). Workflow : `ingress` dans la liste des trois valeurs de Cloud Run, minimum 0 à 3, maximum 1 à 100, minimum ≤ maximum. |
| Délai, relances | Une exécution ; attente de la réconciliation 70 s au plus par changement ; pas de relance automatique (le propriétaire peut réapprouver une nouvelle proposition). |
| Arrêt | Interrupteur général activé, mode maintenance actif ou illisible, disjoncteur ouvert, cible ou valeur hors liste : refus avant toute modification. |
| Vérification | Le message d'approbation montre chaque écart « actuel → référence », la date et l'auteur de la référence. Le workflow attend la réconciliation (statut `en_cours` si elle dépasse 70 s) et rend les champs changés (`ingress A -> B`, `instances x-y -> z-t`) ; le résultat est enregistré sur l'action et envoyé sur Telegram. |
| Retour arrière | La configuration précédente figure dans le compte rendu ; le propriétaire la remet à la main ou par `/shutdown` / `/start_all`. |
| Autonomie | `certified_level: L2` et `requires_approval: true` : **toujours** approuvé sur Telegram, même si un niveau L3 était un jour accordé. Staging et prod restent en L1 par leur environnement. |

### Fiches des runbooks du 2026-12-24 (demandés par le propriétaire)
Communes aux quatre : **dev seulement**, `certified_level: L2` et `requires_approval: true` (approuvés sur Telegram même si un niveau L3 était accordé), refus si l'interrupteur, le mode maintenance ou le disjoncteur l'imposent, limites communes (1 action par cible et par heure, 6 par jour), pas de relance automatique. Le workflow revérifie la cible, l'interrupteur, la maintenance et les paramètres.

| Rubrique | `restart_cloud_run` | `limit_cloud_run_instances` | `run_cloud_run_job` | `cloud_sql_scale` |
|---|---|---|---|---|
| Workflow | `sre-cloud-run-restart` | `sre-cloud-run-scale` | `sre-cloud-run-job` | `sre-cloud-sql-scale` |
| Cible | `my-api-worker` | `my-api` | `file-scanner-signatures` | `monapp-dev-db` |
| Paramètres | aucun | `max_instances` | aucun | `tier` (liste fermée) |
| Diagnostics | `worker_stopped`, `dependency_failure` | `database_saturation` | `scheduled_job_failed` | `database_saturation` |
| Préconditions | dernière révision prête et servant 100 % du trafic ; minimum d'au moins 1 instance | configuration lue ; valeur sous le maximum actuel, pas sous le minimum, jamais sous 2 | état du job lu, aucune exécution en cours | instance prête, palier supérieur, 2 crans au plus |
| Carence | 30 min | 30 min | 60 min (ClamAV bloque un client trop insistant) | 120 min |
| Droits de `sre-remediation-sa` | rôle `sreRemediationCloudRun` sur le worker | déjà accordés | rôle `sreRemediationRunJob` sur ce job (lire, lancer) | rôle `sreRemediationCloudSqlScale`, condition IAM sur cette instance |
| Preuve | une révision créée depuis la proposition sert tout le trafic, incident résolu | maximum en place, incident résolu | exécution réussie depuis la proposition ; l'alerte n'est pas attendue (elle ne se referme qu'au bout d'une heure) | palier en place, instance prête, incident résolu |
| Retour arrière | `rollback_cloud_run` | à la main (console), ou prochain `apply` Terraform | sans objet | à la main ; **reporter `db_tier` dans Terraform**, sinon le prochain `apply` ramène l'ancien palier |

- **Limite assumée** : Cloud SQL n'a pas de droit limité au palier. `cloudsql.instances.update` permet de modifier d'autres réglages de l'instance ; seul le workflow utilise ce compte, et il n'envoie que `settings.tier`.
- **Disque de la base** : pas de runbook. L'augmentation automatique du stockage est active par défaut et Terraform ne la coupe pas.
- **Redis** : pas de runbook d'agrandissement. Une mémoire pleine vient le plus souvent d'un worker arrêté, et agrandir une instance BASIC peut vider les files. Le contexte contient la part de mémoire utilisée.
- **Données envoyées au modèle** : pour un job, dates, issue et code de Cloud Run des 5 dernières exécutions, jamais ses journaux ; pour Redis, la part de mémoire utilisée. Le service `file-scanner` rejoint les composants lus : ses erreurs passent par le même masquage (ADR 0019).

### Outils d'enquête du modèle (lecture seule, 2026-12-20)
Pendant le diagnostic, le modèle peut **lire** davantage sur l'état des composants par l'appel de fonctions de Gemini (`src/diagnostics/investigation.ts`). Ce ne sont pas des runbooks : aucun n'écrit, et ils ne passent pas par le moteur de règles.
| Outil | Paramètres (listes fermées) | Lecture |
|---|---|---|
| `get_component_config` | composant de `components.yaml` | configuration en direct (Cloud Run, Cloud SQL, Redis), mêmes champs que le contexte |
| `get_revisions` | service Cloud Run | 10 dernières révisions, trafic, prête ou non |
| `get_application_errors` | service Cloud Run ; fenêtre 1, 5 ou 24 h | erreurs de l'application, texte masqué (ADR 0019), 50 groupes au plus |
| `get_request_metrics` | service Cloud Run ; fenêtre 1, 5 ou 24 h | requêtes par classe de réponse, une vingtaine de points |
| `get_platform_logs` | service Cloud Run ; fenêtre 1, 5 ou 24 h | journaux système de Cloud Run et requêtes comptées par route |

Garde-fous :
- **6 appels au plus** par diagnostic, et seulement à la première tentative ; plus d'enquête quand il reste moins de 15 s du budget : la réponse finale est alors demandée en JSON, outils interdits.
- Paramètres validés par un schéma strict : valeur hors liste ou paramètre en trop = `invalid_arguments`, rien n'est lu. Aucun texte libre, aucune URL, aucune expression.
- Chaque résultat passe par le contrôle final de `privacy.ts` ; un résultat douteux est remplacé par `refused_personal_data`.
- Les appels (outil, paramètres, issue) sont enregistrés avec le diagnostic (`diagnostics/{id}.toolCalls`) et dans le journal `diagnosis_recorded`.
- Ajouter un outil ou un composant = une PR relue sur `src/diagnostics/investigation.ts` ou `policies/components.yaml`, et le droit de lecture correspondant (`infra/modules/observability/sre-agent.tf`).

### Workflows (Cloud Workflows)
Un workflow par runbook qui agit : `sre-cloud-run-rollback`, `sre-cloud-run-scale`, `sre-cloud-run-restore` (2026-12-21), `sre-cloud-run-restart`, `sre-cloud-run-job` et `sre-cloud-sql-scale` (2026-12-24). Les runbooks de lecture n'en ont pas : leurs données sont déjà dans le contexte du diagnostic. Chacun refuse d'agir si l'interrupteur général est activé ou si le **mode maintenance** (`control/maintenance`, posé par `/shutdown`) est actif.
- Entrée unique : `{ runbook_id, incident_id, target, parameters }`. Le workflow **revérifie** les paramètres, l'interrupteur, les préconditions et la liste des cibles, exécute par les connecteurs Google Cloud, contrôle le résultat, écrit l'exécution (collection `runbook_executions`) et rend un statut.
- **Jamais** d'expression, de commande ou d'URL libre en entrée.

### Vérification après action (2026-12-22, `apps/sre-agent/src/verification/`)
Un workflow réussi ne prouve pas le rétablissement : l'action passe en `verifying`, et c'est le code de l'agent (jamais le modèle) qui rend le verdict.
- **Déclenchement** : top Cloud Scheduler `sre-verify` toutes les 5 min (`kind = "verify"` sur `sre-alerts`), et au battement par sécurité. Sans action à vérifier : une lecture Firestore, aucune écriture.
- **Preuves**, toutes exigées :
  1. le changement est en place sur la cible : révision demandée à 100 % du trafic (retour arrière), nombre d'instances demandé (instances), aucun écart avec la référence (restauration) ; pour les runbooks du 2026-12-24, voir leurs fiches ;
  2. l'incident d'origine est résolu, **sans réouverture** depuis la fin du workflow, depuis au moins `stabilisation_minutes`, et aucun autre incident de la même alerte ou de la même cible n'est en cours (Monitoring ouvre un nouvel incident quand une condition refermée se redéclenche : ouvert après l'action, c'est une rechute) ;
  3. la part de réponses 5xx de la cible depuis l'action reste sous `max_error_ratio` ; sous `min_requests` requêtes, cette preuve est neutre (l'absence de trafic ne prouve rien, l'incident décide). Seuls comptent les points de mesure entièrement postérieurs à `settle_minutes` (jamais d'erreur d'avant l'action).
- **Délais** (`policies/thresholds.yaml`, bloc `verification`) : pas de verdict avant `settle_minutes` (5) ; stabilisation 10 min ; échéance `deadline_minutes` (60) après la fin du workflow (sans trafic, l'alerte 5xx ne se referme que par `auto_close`, 30 min). La cible reste verrouillée jusqu'au verdict (aucune autre action sur elle).
- **Verdicts** : `succeeded` (propriétaire prévenu) ; `verification_failed` aussitôt si le changement est absent ou si l'incident se rouvre, sinon à l'échéance (incident toujours ouvert, erreurs élevées, preuves illisibles) : propriétaire prévenu sur Telegram, **aucune autre action automatique**, l'échec compte pour le disjoncteur. En mode maintenance, la vérification est suspendue et l'action finit `unverified` (comptée dans les limites, pas comme un échec). L'interrupteur général ne l'arrête pas : elle ne fait que lire.
- **Reprise** : le nom de l'exécution est enregistré dès son lancement ; une action restée `running` (agent arrêté, délai d'attente dépassé) est relue au top suivant. Une erreur après le lancement (enregistrement du nom, lecture de l'état) ne vaut jamais échec : l'action reste `running` et le balayage tranche. Sans exécution connue ou lisible une fois le verrou expiré : `failed`, propriétaire prévenu.
- Chaque passage d'état est atomique (une seule transition gagne, un seul message) ; la capture automatique de la configuration de référence attend qu'aucune action ne soit `running` ou `verifying`.

## Conséquences
- Le catalogue est la surface d'action de l'agent : l'élargir = une PR relue sur `policies/` et le workflow correspondant, puis la certification (ADR 0022).
- Tests obligatoires du moteur : chaque règle a un cas de refus ; proposition hors catalogue, cible inconnue, paramètre hors bornes, JSON invalide, carence non écoulée, interrupteur coupé.
