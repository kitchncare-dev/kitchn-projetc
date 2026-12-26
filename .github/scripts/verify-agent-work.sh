#!/usr/bin/env bash
# Vérification automatique (sans IA) du travail du developer, entre le développement et la relecture :
#   - fichiers non commités, fichiers générés commités (suivis alors qu'ignorés par .gitignore) ;
#   - tests de l'API et/ou lint + build du front, selon les parties modifiées.
# Le résultat est écrit en Markdown dans le fichier passé en argument : il est donné au reviewer,
# et au developer s'il doit corriger. Le reviewer n'a donc pas à relancer ces commandes (économie de tokens).
#
# Utilisé par agent-dev.yml, qui en fait une COPIE avant que les agents ne touchent au dépôt.
# Écrit « ok=true|false » dans $GITHUB_OUTPUT. Ne fait jamais échouer le workflow.

set -uo pipefail

OUT="${1:?fichier de sortie attendu}"
OK=true
CHANGED=$(git diff --name-only origin/dev...HEAD)

section() {  # titre, statut, sortie (20 dernières lignes)
  printf '### %s : %s\n\n```\n%s\n```\n\n' "$1" "$2" "$(echo "$3" | tail -n 20)"
}

{
  echo "## Vérifications automatiques (workflow, sans IA)"
  echo
  if [ -z "$CHANGED" ]; then
    echo "⛔ Aucun commit par rapport à dev."
    OK=false
  else
    echo "Fichiers modifiés :"
    echo '```'; echo "$CHANGED"; echo '```'
    echo
  fi

  DIRTY=$(git status --porcelain)
  if [ -n "$DIRTY" ]; then
    section "Fichiers non commités" "⛔ à commiter ou à ignorer" "$DIRTY"
    OK=false
  fi

  IGNORED=$(git ls-files -ci --exclude-standard)
  if [ -n "$IGNORED" ]; then
    section "Fichiers générés commités (ignorés par .gitignore)" "⛔ à retirer avec git rm --cached" "$IGNORED"
    OK=false
  fi

  # API NestJS : les workflows des agents fournissent une base PostgreSQL jetable (DATABASE_URL),
  # les tests e2e de la base tournent donc comme dans la CI (job ci-api).
  if echo "$CHANGED" | grep -q '^apps/api/'; then
    for STEP in lint test test:e2e build; do
      if LOG=$(npm --prefix apps/api run "$STEP" 2>&1); then
        section "API : npm run $STEP" "✅ passé" "$LOG"
      else
        section "API : npm run $STEP" "⛔ échec" "$LOG"; OK=false
      fi
    done
  fi

  if echo "$CHANGED" | grep -q '^apps/web/'; then
    if LOG=$(npm --prefix apps/web run lint 2>&1); then
      section "Lint front" "✅ passé" "$LOG"
    else
      section "Lint front" "⛔ échec" "$LOG"; OK=false
    fi
    if LOG=$(npm --prefix apps/web run build 2>&1); then
      section "Build front" "✅ passé" "$LOG"
    else
      section "Build front" "⛔ échec" "$LOG"; OK=false
    fi
  fi

  # Application iPhone : seulement sur la machine macOS de agent-ios (Xcode)
  if echo "$CHANGED" | grep -q '^apps/ios/'; then
    for STEP in lint test ui; do
      if ! command -v xcodebuild > /dev/null; then
        section "iPhone : $STEP" "⛔ impossible sans Xcode" "Une tâche sur apps/ios se lance avec le label ai-ios."; OK=false
      elif LOG=$(bash apps/ios/scripts/verify.sh "$STEP" 2>&1); then
        section "iPhone : $STEP" "✅ passé" "$LOG"
      else
        section "iPhone : $STEP" "⛔ échec" "$LOG"; OK=false
      fi
    done
  fi

  if ! echo "$CHANGED" | grep -qE '^apps/(api|web|ios)/'; then
    echo "Ni l'API, ni le front, ni l'application iPhone ne sont modifiés : pas de test à lancer."
  fi
} > "$OUT"

echo "ok=$OK" >> "${GITHUB_OUTPUT:-/dev/null}"
echo "Vérification : ok=$OK"
cat "$OUT"
exit 0
