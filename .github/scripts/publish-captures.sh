#!/usr/bin/env bash
# Montre les captures d'écran de l'application iPhone dans une PR ou une issue (sans IA) :
#   1. ne garde que les écrans nouveaux ou différents de ceux de dev (refs/captures/dev, changed-captures.py) ;
#   2. les range dans un commit à part, sous refs/captures/<numéro> : hors des branches, jamais fusionné ni cloné ;
#   3. écrit un commentaire qui les affiche, ou met à jour celui qui existe déjà.
# À la fusion dans dev, promote-captures.sh en fait la référence.
#
# Utilisé par ci.yml (chaque PR qui touche apps/ios), agent-ios.yml et agent-ios-fix.yml.
# Compatible avec bash 3.2 (macOS). Variables attendues :
#   GH_TOKEN  jeton du workflow (contents et pull-requests ou issues en écriture)
#   REPO      dépôt (propriétaire/nom)
#   NUMBER    numéro de la PR ou de l'issue
#   CAPTURES  dossier des images
#   SOURCE    ce que montrent les captures, pour le titre (« commit abc1234 »)
#   RUN_URL   exécution du workflow
set -euo pipefail

MARKER="<!-- captures-ios -->"

# Seulement des images PNG au nom simple : ce nom est recopié dans le commentaire
IMAGES=()
for file in "$CAPTURES"/*.png; do
  [ -f "$file" ] || continue
  name=$(basename "$file" .png)
  if [[ "$name" =~ ^[a-z0-9-]+$ ]] && [ "$(head -c 8 "$file" | od -An -tx1 | tr -d ' \n')" = "89504e470d0a1a0a" ]; then
    IMAGES+=("$name")
  else
    echo "Ignorée : nom ou format inattendu."
  fi
done
if [ "${#IMAGES[@]}" -eq 0 ]; then
  echo "Aucune capture à publier."
  exit 0
fi

HERE=$(cd "$(dirname "$0")" && pwd)
WORK=$(mktemp -d)
REMOTE="${CAPTURES_REMOTE:-https://x-access-token:${GH_TOKEN}@github.com/${REPO}.git}"
TOTAL=${#IMAGES[@]}

# Un commit sans parent, construit dans un dépôt vide : rien du code n'y entre
push_images() {
  git init -q "$WORK/push"
  for name in "${IMAGES[@]}"; do cp "$CAPTURES/$name.png" "$WORK/push/"; done
  git -C "$WORK/push" add .
  git -C "$WORK/push" -c user.name="github-actions[bot]" -c user.email="41898282+github-actions[bot]@users.noreply.github.com" \
    commit -q -m "Captures de l'application iPhone ($NUMBER)"
  SHA=$(git -C "$WORK/push" rev-parse HEAD)
  git -C "$WORK/push" push -q "$REMOTE" "+HEAD:refs/captures/$NUMBER"
}

# Sans référence (première fois), tout est nouveau
git init -q "$WORK/reference"
if git -C "$WORK/reference" fetch -q --depth 1 "$REMOTE" refs/captures/dev 2> /dev/null; then
  git -C "$WORK/reference" checkout -q FETCH_HEAD
fi
mkdir "$WORK/candidates"
for name in "${IMAGES[@]}"; do cp "$CAPTURES/$name.png" "$WORK/candidates/"; done
python3 -B "$HERE/changed-captures.py" "$WORK/candidates" "$WORK/reference" > "$WORK/changed.txt"
IMAGES=()
KINDS=()
while read -r kind name; do
  KINDS+=("$kind")
  IMAGES+=("$name")
done < "$WORK/changed.txt"
SHOWN=${#IMAGES[@]}

EXISTING=$(gh api "repos/$REPO/issues/$NUMBER/comments?per_page=100" --paginate \
  --jq ".[] | select(.user.type == \"Bot\" and (.body | startswith(\"$MARKER\"))) | .id" | head -n 1)
if [ "$SHOWN" -eq 0 ] && [ -z "$EXISTING" ]; then
  echo "Aucun écran modifié ($TOTAL identiques à dev) : pas de commentaire."
  exit 0
fi
if [ "$SHOWN" -gt 0 ]; then
  push_images
else
  # Un essai précédent avait modifié des écrans, plus celui-ci : ses captures ne doivent pas devenir la référence
  git -C "$WORK/reference" push -q "$REMOTE" ":refs/captures/$NUMBER" 2> /dev/null || true
fi

# Tableau de trois captures par ligne
{
  echo "$MARKER"
  echo "### Captures de l'application iPhone"
  echo
  echo "$SOURCE · [exécution]($RUN_URL) · données inventées"
  echo
  echo "Écrans nouveaux ou modifiés : $SHOWN. Identiques à \`dev\`, non affichés : $((TOTAL - SHOWN))."
  echo
  [ "$SHOWN" -eq 0 ] || echo "<table>"
  count=0
  for name in ${IMAGES[@]+"${IMAGES[@]}"}; do
    [ $((count % 3)) -eq 0 ] && echo "<tr>"
    url="https://github.com/$REPO/raw/$SHA/$name.png"
    echo "<td align=\"center\"><a href=\"$url\"><img src=\"$url\" width=\"240\" alt=\"$name\"></a><br>$name (${KINDS[$count]})</td>"
    count=$((count + 1))
    [ $((count % 3)) -eq 0 ] && echo "</tr>"
  done
  [ $((count % 3)) -eq 0 ] || echo "</tr>"
  [ "$SHOWN" -eq 0 ] || echo "</table>"
} > "$WORK/comment.md"

if [ -n "$EXISTING" ]; then
  gh api -X PATCH "repos/$REPO/issues/comments/$EXISTING" -F "body=@$WORK/comment.md" --silent
else
  gh api "repos/$REPO/issues/$NUMBER/comments" -F "body=@$WORK/comment.md" --silent
fi
echo "$SHOWN capture(s) publiée(s) sur #$NUMBER, sur $TOTAL."
