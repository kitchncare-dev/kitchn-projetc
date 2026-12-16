#!/usr/bin/env bash
# ---------------------------------------------------------------------------
# Observabilité (ADR 0016) : vérifications à lancer À LA MAIN par un humain, après « terraform apply ».
#
#   infra/scripts/observability.sh test-telegram [dev]   envoie une fausse alerte au pont Telegram (/alert)
#   infra/scripts/observability.sh status [dev|prod]     liste les règles d'alerte, les tests de disponibilité
#                                                        et les canaux de notification de l'environnement
#
# Prérequis : gcloud connecté avec un compte qui peut lire le secret « monitoring-alert-webhook-password »
# et Cloud Monitoring. Le mot de passe n'est jamais affiché.
# ---------------------------------------------------------------------------
set -euo pipefail

project_of() {
  case "$1" in
    dev) echo "kitchn-dev-515310" ;;
    prod) echo "kitchn-prod-515310" ;;
    *) echo "Environnement inconnu : $1 (dev ou prod)" >&2; exit 2 ;;
  esac
}

test_telegram() {
  local env="${1:-dev}" project url password
  [ "$env" = "dev" ] || { echo "Le pont Telegram n'existe qu'en dev." >&2; exit 2; }
  project="$(project_of "$env")"
  url="$(gcloud run services describe telegram-bridge --project "$project" --region europe-west9 --format 'value(status.url)')/alert"
  password="$(gcloud secrets versions access latest --secret monitoring-alert-webhook-password --project "$project")"
  local now; now="$(date +%s)"
  local body
  body=$(cat <<JSON
{"version":"1.2","incident":{"incident_id":"test-$now","state":"open","started_at":$now,
"policy_name":"[TEST] Alerte d'essai","condition_name":"Envoi manuel (infra/scripts/observability.sh)",
"summary":"Si vous lisez ce message, la chaîne Cloud Monitoring -> Telegram fonctionne.",
"documentation":{"content":"Aucune action : alerte de test.","mime_type":"text/markdown"}}}
JSON
)
  # Le mot de passe passe par un fichier de configuration curl temporaire, pas par la ligne de commande
  local config code
  config="$(mktemp)"
  printf 'user = "monitoring:%s"\n' "$password" > "$config"
  code="$(curl -sS -o /dev/null -w '%{http_code}' -K "$config" -H 'Content-Type: application/json' -d "$body" "$url" || true)"
  rm -f "$config"
  if [ "$code" = "200" ]; then echo "OK : alerte de test envoyée, vérifiez Telegram."; else echo "Échec : HTTP $code ($url)" >&2; exit 1; fi
}

status() {
  local project; project="$(project_of "${1:-dev}")"
  echo "== Règles d'alerte ($project)"
  gcloud alpha monitoring policies list --project "$project" --format 'table(displayName,enabled,severity)'
  echo "== Tests de disponibilité"
  gcloud monitoring uptime list-configs --project "$project" --format 'table(displayName,httpCheck.path,period)'
  echo "== Canaux de notification"
  gcloud beta monitoring channels list --project "$project" --format 'table(displayName,type,enabled)'
}

case "${1:-}" in
  test-telegram) test_telegram "${2:-dev}" ;;
  status) status "${2:-dev}" ;;
  *) sed -n '2,12p' "$0"; exit 2 ;;
esac
