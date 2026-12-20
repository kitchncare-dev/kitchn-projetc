# Projet AIOps de dev : préparation et mise en route

Terraform ne crée pas le projet : il faut un compte de facturation, et il appartient au propriétaire.
Ce dossier décrit le projet AIOps de dev (ADR 0018) ; la prod suivra le même modèle (`aiops-prod`), une fois le lot 2 validé en dev.

## 1. Créer le projet (console Google Cloud)
- Projet `kitchn-aiops-dev-515310`, créé le 2026-12-20 par `aiops-creer-projet.sh` (identifiant reporté dans `local.project_id` de `main.tf`).
- L'associer au compte de facturation de l'essai gratuit (crédit utilisable pour Gemini sur Vertex AI, ADR 0019).
- Le compte qui applique ce dossier doit pouvoir lire le projet `kitchn-dev-515310` (son numéro est lu par Terraform).

## 2. Créer le bucket d'état Terraform
- Bucket `kitchn-aiops-dev-515310-tfstate` (créé le 2026-12-20 ; un autre nom serait à reporter dans le bloc `backend`), région `europe-west1`, accès uniforme, gestion des versions activée.

## 3. Appliquer ce dossier
```bash
terraform -chdir=infra/envs/aiops-dev init
```
```bash
terraform -chdir=infra/envs/aiops-dev apply
```
Résultat : sujet `sre-alerts`, rebut, Firestore (`eur3`), service `sre-agent` avec une image provisoire, comptes de service, alertes de surveillance de l'agent par e-mail, battement toutes les 6 h. L'interrupteur `control/kill_switch` est **activé**.

Avant le premier `apply`, vérifier la syntaxe (jamais lancé pendant le développement) :
```bash
terraform -chdir=infra/envs/aiops-dev init -backend=false
```
```bash
terraform -chdir=infra/envs/aiops-dev validate
```

À vérifier à cette étape :
- l'e-mail de l'agent de notification Monitoring du projet de dev (`service-<numéro>@gcp-sa-monitoring-notification.iam.gserviceaccount.com`) : c'est le nom attendu, à confirmer dans la documentation de Google sur les canaux Pub/Sub ;
- la création de Firestore en `eur3` (une seule base par défaut par projet ; l'emplacement ne se change plus ensuite).

## 4. Déployer l'image de l'agent
Workflow `.github/workflows/deploy-sre-agent.yml` : à chaque push sur `dev` qui touche `apps/sre-agent/`, ou à la main (Actions → deploy-sre-agent → Run workflow). Il teste l'agent, publie l'image dans `image_repository`, met à jour le seul service `sre-agent`, vérifie que la nouvelle révision est prête et revient à la précédente en cas d'échec.

À créer une fois dans GitHub (Settings → Environments → `aiops-dev`), en variables (pas en secrets, rien n'est secret) :
- `GCP_PROJECT_ID` = `kitchn-aiops-dev-515310` ;
- `GCP_REGION` = `europe-west1` ;
- `WIF_PROVIDER`, `DEPLOY_SA`, `IMAGE_REPOSITORY` = sorties `wif_provider`, `deploy_service_account`, `image_repository`.

La CI (`ci.yml`, job `ci-sre-agent`) teste aussi l'agent sur chaque PR qui le touche, image Docker comprise.

## 5. Raccorder le projet de dev
Dans `infra/envs/dev/main.tf`, renseigner `local.sre_alerts_topic` et `local.sre_agent_service_account` (sorties `alerts_topic` et `agent_service_account`), puis appliquer `infra/envs/dev`.
Cela ajoute :
- un canal Pub/Sub à toutes les règles d'alerte de dev, en plus de l'e-mail et de Telegram ;
- des droits de **lecture** pour `sre-agent-sa`.

## 6. Critère du lot 2
Une alerte de dev (par exemple en coupant le front quelques minutes) arrive dans `sre-agent` et apparaît dans Firestore (`incidents/…`), **sans appel au modèle ni action**.
Le format réel du message de Monitoring est vérifié sur ce premier message (journal `alert_received` de l'agent).

## 7. Mise en veille après les tests
- Remettre `local.sre_alerts_topic = ""` dans `infra/envs/dev/main.tf` et appliquer : plus aucune alerte de dev n'est envoyée à l'agent.
- Garder l'interrupteur activé.
- Le service reste à 0 instance : coût quasi nul.
