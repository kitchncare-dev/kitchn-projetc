#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Durabilité Redis, PARTIE 1 (ADR 0024, couches 1b et 2) : à lancer À LA MAIN par un humain.
#   - instantanés RDB de Memorystore (toutes les heures) ;
#   - métrique « worker_sweeps_completed » et alerte « Balayages du worker arrêtés ».
#
#   infra/scripts/redis-partie1.sh dev
#   infra/scripts/redis-partie1.sh prod
#
# Quand : APRÈS le déploiement du code de la partie 1 dans l'environnement (le worker doit déjà écrire
# « sweep_completed », sinon l'alerte d'absence partirait aussitôt). Depuis la branche déployée :
# dev pour dev, main pour prod, à jour (git pull).
# Le script s'arrête si le plan supprime ou recrée une ressource (une instance Redis recréée changerait
# d'hôte, de mot de passe AUTH et de certificat, et viderait les files).
# Prérequis : terraform, gcloud (connecté, droits du projet), jq.
# ---------------------------------------------------------------------------
set -euo pipefail

ENV_NAME="${1:-}"
case "$ENV_NAME" in
  dev) PROJECT="kitchn-dev-515310" ;;
  prod) PROJECT="kitchn-prod-515310" ;;
  *) echo "Usage : $0 dev|prod" >&2; exit 2 ;;
esac
REGION="europe-west9"
ROOT="$(git rev-parse --show-toplevel)"
ENV_DIR="$ROOT/infra/envs/$ENV_NAME"
WORK="$(mktemp -d)"
trap 'rm -rf "$WORK"' EXIT

for tool in terraform gcloud jq; do
  command -v "$tool" >/dev/null || { echo "Outil manquant : $tool" >&2; exit 1; }
done
grep -q 'persistence_config' "$ROOT/infra/modules/app/notifications.tf" \
  || { echo "Cette copie ne contient pas la partie 1 (persistence_config absent) : git pull sur la bonne branche." >&2; exit 1; }

echo "== 1/5 Le worker de $ENV_NAME écrit-il déjà « sweep_completed » ? (15 dernières minutes)"
LAST="$(gcloud logging read \
  "resource.type=\"cloud_run_revision\" AND resource.labels.service_name=\"my-api-worker\" AND textPayload:\"sweep_completed\"" \
  --project "$PROJECT" --freshness=15m --limit=1 --format='value(timestamp)')"
if [ -z "$LAST" ]; then
  echo "Aucun battement : le code de la partie 1 n'est pas déployé, ou l'environnement est éteint." >&2
  echo "Déploie d'abord (fusion + workflow deploy), allume l'environnement (/start_all), puis relance." >&2
  exit 1
fi
echo "   dernier battement : $LAST"

echo "== 2/5 terraform init + plan ($ENV_NAME)"
terraform -chdir="$ENV_DIR" init -input=false
terraform -chdir="$ENV_DIR" plan -input=false -out="$WORK/plan.tfplan"
terraform -chdir="$ENV_DIR" show -json "$WORK/plan.tfplan" > "$WORK/plan.json"

echo "== 3/5 Contrôle du plan"
DESTROY="$(jq -r '.resource_changes[] | select(.change.actions | index("delete")) | .address' "$WORK/plan.json")"
if [ -n "$DESTROY" ]; then
  echo "ARRÊT : le plan supprime ou recrée ces ressources :" >&2
  echo "$DESTROY" >&2
  exit 1
fi
REDIS_ACTION="$(jq -r '[.resource_changes[] | select(.address == "module.app.google_redis_instance.queues") | .change.actions | join(",")] | first // "aucun"' "$WORK/plan.json")"
echo "   Redis (module.app.google_redis_instance.queues) : $REDIS_ACTION (attendu : update)"
echo "   Ressources modifiées :"
jq -r '.resource_changes[] | select(.change.actions != ["no-op"]) | "     \(.change.actions | join(",")) \(.address)"' "$WORK/plan.json"

read -r -p "Appliquer ce plan sur $ENV_NAME ? Tape « oui » : " ANSWER
[ "$ANSWER" = "oui" ] || { echo "Annulé."; exit 0; }

echo "== 4/5 terraform apply"
terraform -chdir="$ENV_DIR" apply -input=false "$WORK/plan.tfplan"

echo "== 5/5 Vérifications"
gcloud redis instances describe "queues-$ENV_NAME" --region "$REGION" --project "$PROJECT" \
  --format='value(state,persistenceConfig.persistenceMode,persistenceConfig.rdbSnapshotPeriod)'
echo "   (attendu : READY RDB ONE_HOUR)"
gcloud logging metrics describe worker_sweeps_completed --project "$PROJECT" --format='value(name)'
(gcloud monitoring policies list --project "$PROJECT" --filter='displayName:"Balayages du worker"' --format='value(displayName,enabled)' 2>/dev/null \
  || gcloud alpha monitoring policies list --project "$PROJECT" --filter='displayName:"Balayages du worker"' --format='value(displayName,enabled)')
echo "Partie 1 appliquée sur $ENV_NAME."
