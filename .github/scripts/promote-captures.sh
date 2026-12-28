#!/usr/bin/env bash
# Après une fusion dans dev : les captures nouvelles ou modifiées de la PR (refs/captures/<numéro>) complètent la
# référence (refs/captures/dev), à laquelle les PR suivantes sont comparées. Utilisé par ci.yml.
# Variables attendues :
#   GH_TOKEN  jeton du workflow (contents en écriture, pull-requests en lecture)
#   REPO      dépôt (propriétaire/nom)
#   COMMIT    commit de la fusion
set -euo pipefail

NUMBER=$(gh api "repos/$REPO/commits/$COMMIT/pulls" --jq '[.[] | select(.base.ref == "dev")][0].number // empty')
if ! [[ "$NUMBER" =~ ^[0-9]+$ ]]; then
  echo "Aucune PR pour ce commit : la référence ne change pas."
  exit 0
fi

WORK=$(mktemp -d)
REMOTE="${CAPTURES_REMOTE:-https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git}"
git init -q "$WORK"
has_ref() { [ -n "$(git -C "$WORK" ls-remote "$REMOTE" "refs/captures/$1")" ]; }

if ! has_ref "$NUMBER"; then
  echo "La PR #$NUMBER n'a modifié aucun écran."
  exit 0
fi
# La référence d'abord, puis les captures de la PR par-dessus
for name in dev "$NUMBER"; do
  if has_ref "$name"; then
    git -C "$WORK" fetch -q --depth 1 "$REMOTE" "refs/captures/$name"
    git -C "$WORK" checkout -q FETCH_HEAD -- .
  fi
done
git -C "$WORK" -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
  commit -q --allow-empty -m "Captures de référence de l'application iPhone (jusqu'à #$NUMBER)"
git -C "$WORK" push -q "$REMOTE" "+HEAD:refs/captures/dev"
echo "Référence complétée par les captures de la PR #$NUMBER."
