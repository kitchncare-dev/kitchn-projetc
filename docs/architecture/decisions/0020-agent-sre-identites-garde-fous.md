# ADR 0020 : agent SRE, identités, droits et garde-fous

- **Date** : 2026-12-19
- **Statut** : **accepté par le propriétaire le 2026-12-20**. Comptes de service et droits de lecture écrits dans Terraform (non appliqués) ; garde-fous 1 à 4 et 6 dans le moteur de règles (lot 4, `apps/sre-agent/src/policy/`). Les droits de remédiation restent à créer avec les workflows (lot 5). **Phase à terminer avant d'autoriser la moindre remédiation.**
- **ADR liés** : 0006 (moindre privilège, base), 0018 (architecture), 0021 (moteur de règles), 0022 (autonomie).

## Contexte
L'agent SRE lit l'état de la production et, à terme, la modifie. Le risque principal n'est pas une panne de l'agent mais une **action erronée ou détournée** (réponse fausse du modèle, injection de consignes par des journaux, bug, compte compromis). La sécurité doit tenir **sans faire confiance au modèle**.

## Décision proposée

### Trois identités, trois responsabilités
| Compte de service (projet AIOps) | Rôle | Droits (au plus près des ressources) | Jamais |
|---|---|---|---|
| `sre-agent-sa` | service `sre-agent` : réception, diagnostic, décision | lecture Monitoring (`roles/monitoring.viewer`), lecture des journaux (`roles/logging.viewer`, ou rôle personnalisé limité aux journaux des services surveillés), lecture des services Cloud Run (`roles/run.viewer`), lecture des métadonnées Cloud SQL (`roles/cloudsql.viewer`) sur les projets surveillés ; `roles/aiplatform.user`, `roles/datastore.user` (Firestore) dans le projet AIOps ; droit d'**invoquer** les workflows du catalogue (`roles/workflows.invoker`, sur chaque workflow) | aucun droit de modification sur l'infrastructure ; aucune connexion à Cloud SQL (`cloudsql.client`) |
| `sre-orchestrator-sa` | identité d'exécution des workflows | lecture de leurs propres paramètres, écriture du résultat dans Firestore, droit d'**agir en tant que** `sre-remediation-sa` (`roles/iam.serviceAccountTokenCreator` sur ce seul compte) | aucun droit direct sur les services visés |
| `sre-remediation-sa` | actions correctives, utilisée seulement par les étapes d'un workflow | **rôles personnalisés** minimaux, accordés **sur chaque service autorisé** et non sur le projet : bascule du trafic d'un service Cloud Run (`run.services.get`, `run.services.update`, `run.revisions.list` sur `my-api`, `my-web-app`), changement de capacité Cloud SQL (`cloudsql.instances.update`, seulement si le runbook est accepté) | suppression de quoi que ce soit, IAM, réseau, secrets, Terraform, migrations |

- `my-api-worker` (1 instance par conception, ADR 0010) et le Job `my-api-migrate` sont **hors périmètre** des actions. **Exception décidée par le propriétaire le 2026-12-23** : en **dev seulement**, `rollback_cloud_run` peut viser `my-api-worker`, toujours après approbation sur Telegram. Le nombre d'instances et la configuration du worker restent interdits à l'agent ; staging et prod sont inchangés. **Étendu le 2026-12-24**, toujours en dev et après approbation : redémarrage du worker, relance du job `file-scanner-signatures`, palier de `monapp-dev-db` (fiches : ADR 0021). `my-api-migrate` reste hors périmètre.
- Le compte `iam.serviceAccountUser` nécessaire pour mettre à jour un service Cloud Run est donné **sur le compte d'exécution de ce service seulement**.
- Le canal de notification Pub/Sub de Monitoring publie avec le compte de service géré par Monitoring (`roles/pubsub.publisher` sur le seul sujet `sre-alerts`). L'abonnement push vers `sre-agent` utilise un jeton OIDC d'un compte dédié, vérifié par le service (pas d'accès public à `sre-agent`).
- Journaux d'audit Cloud (Admin Activity, actifs par défaut ; Data Access pour Firestore et Workflows à activer) sur le projet AIOps et les projets surveillés.

### Sept garde-fous, indépendants du modèle
1. **Liste des projets et ressources** autorisés (par environnement), dans `policies/permissions.yaml`, versionnée dans Git. Doublée par l'IAM : une ressource hors liste n'a de toute façon pas de droit accordé.
2. **Liste des actions** : seulement les runbooks du catalogue (ADR 0021). Aucune commande libre.
3. **Limites** de capacité et de fréquence : par exemple au plus N instances Cloud Run, au plus une action par service par heure, au plus M actions par jour sur toute la plateforme.
4. **Délai de carence (cooldown)** par incident et par service : pas de nouvelle action tant que la vérification de la précédente n'est pas terminée.
5. **Validation des paramètres** deux fois : dans l'agent (schéma du runbook) et dans le workflow (qui revérifie et refuse tout paramètre inattendu).
6. **Interrupteur général (kill switch)**, voir ci-dessous.
7. **Audit complet** : chaque décision (acceptée ou refusée, avec la règle en cause), chaque exécution et son résultat dans Firestore, et en journaux structurés.

### Interrupteur général
Trois niveaux, du plus rapide au plus radical, **aucun ne dépend du modèle ni de l'agent** :
1. **Document Firestore** `control/kill_switch` (`enabled`, `reason`, `by`, `at`) lu par l'agent avant toute décision **et** par chaque workflow avant d'agir. Basculable par une commande du pont Telegram et à la main dans la console.
2. **Variable de configuration** du service `sre-agent` qui force le niveau L1 (diagnostic seulement), par redéploiement.
3. **Retrait des droits** de `sre-remediation-sa` (désactivation du compte de service) : plus aucune action n'est possible, même si l'agent ou un workflow est défaillant.

Procédure d'arrêt d'urgence à écrire dans le plan (`../aiops/README.md`) et à **tester** avant le niveau L3.

## Conséquences
- Rôles personnalisés et liaisons IAM écrits en Terraform dans `infra/` par un humain ; matrice IAM tenue à jour dans le plan.
- Tests de droits (phase 7) : chaque compte essaie une action hors de son rôle et doit être refusé.
- Le pont Telegram reçoit de nouvelles commandes (interrupteur, approbation, ADR 0022) : code dans `ops/`, réservé à l'humain.
