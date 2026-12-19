#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Durabilité Redis, PARTIE 2 (ADR 0024, couche 1c, boîte d'envoi des e-mails) : à lancer À LA MAIN.
#   - secret « mail-outbox-key » (généré par Terraform, jamais affiché) ;
#   - droit de lecture du compte d'exécution ;
#   - variable MAIL_OUTBOX_KEY sur my-api et my-api-worker.
#
#   infra/scripts/redis-partie2.sh dev
#   infra/scripts/redis-partie2.sh prod
#
# Quand : AVANT que le code de la boîte d'envoi soit déployé dans l'environnement (sans la clé, l'API et le
# worker refusent de démarrer). Depuis :
#   - dev  : la branche claude/redis-outbox à jour, AVANT de fusionner sa PR dans dev ;
#   - prod : la branche dev à jour (boîte d'envoi fusionnée), AVANT de fusionner dev dans main.
# Application CIBLÉE (-target) : seulement la clé et les deux services (et ce dont ils dépendent). L'alerte
# de la partie 1 n'est pas créée ici : en prod, elle partirait avant le déploiement du code qui l'alimente.
# Les services gardent leur image actuelle (Terraform ignore l'image) : l'ancien code ignore la variable.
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
grep -q 'mail_outbox_key' "$ROOT/infra/modules/app/main.tf" \
  || { echo "Cette copie ne contient pas la partie 2 (mail_outbox_key absent) : bonne branche ? git pull ?" >&2; exit 1; }

TARGETS=(
  -target=module.app.google_secret_manager_secret_version.mail_outbox_key
  -target=module.app.google_secret_manager_secret_iam_member.runtime_reads_mail_outbox
  -target=module.app.google_cloud_run_v2_service.my_api
  -target=module.app.google_cloud_run_v2_service.my_api_worker
)

echo "== 1/4 terraform init + plan ciblé ($ENV_NAME)"
terraform -chdir="$ENV_DIR" init -input=false
terraform -chdir="$ENV_DIR" plan -input=false "${TARGETS[@]}" -out="$WORK/plan.tfplan"
terraform -chdir="$ENV_DIR" show -json "$WORK/plan.tfplan" > "$WORK/plan.json"

echo "== 2/4 Contrôle du plan"
DESTROY="$(jq -r '.resource_changes[] | select(.change.actions | index("delete")) | .address' "$WORK/plan.json")"
if [ -n "$DESTROY" ]; then
  echo "ARRÊT : le plan supprime ou recrée ces ressources :" >&2
  echo "$DESTROY" >&2
  exit 1
fi
jq -e '.resource_changes[] | select(.address == "module.app.google_secret_manager_secret.mail_outbox_key")' "$WORK/plan.json" >/dev/null \
  || { echo "ARRÊT : le secret mail-outbox-key n'est pas dans le plan." >&2; exit 1; }
echo "   Ressources modifiées :"
jq -r '.resource_changes[] | select(.change.actions != ["no-op"]) | "     \(.change.actions | join(",")) \(.address)"' "$WORK/plan.json"
echo "   (Terraform signale l'application ciblée : c'est voulu.)"

read -r -p "Appliquer ce plan sur $ENV_NAME ? Tape « oui » : " ANSWER
[ "$ANSWER" = "oui" ] || { echo "Annulé."; exit 0; }

echo "== 3/4 terraform apply"
terraform -chdir="$ENV_DIR" apply -input=false "$WORK/plan.tfplan"

echo "== 4/4 Vérifications (aucune valeur de secret affichée)"
gcloud secrets versions list mail-outbox-key --project "$PROJECT" --format='value(name,state)'
echo "   (attendu : une version ENABLED)"
for service in my-api my-api-worker; do
  HAS_KEY="$(gcloud run services describe "$service" --project "$PROJECT" --region "$REGION" --format=json \
    | jq -r '[.spec.template.spec.containers[0].env[]?.name] | index("MAIL_OUTBOX_KEY") != null')"
  READY="$(gcloud run services describe "$service" --project "$PROJECT" --region "$REGION" \
    --format='value(status.conditions[0].status)')"
  echo "   $service : MAIL_OUTBOX_KEY=$HAS_KEY prêt=$READY (attendu : true True)"
done
echo "Partie 2 appliquée sur $ENV_NAME. Le code de la boîte d'envoi peut maintenant y être déployé."
