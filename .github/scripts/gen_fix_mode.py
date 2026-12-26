"""Adaptations du workflow généré pour le mode « fix » (label ai-fix sur une PR ai/*).

Utilisé par gen_agent_dev.py : chaque remplacement doit trouver son texte exactement une fois,
sinon la génération s'arrête (le générateur et ce fichier doivent rester cohérents).
"""

FIX_HEADER = """# Label « ai-fix » sur une PR ai/* => corrections par les agents, sur la même branche.
# Le label est posé à la main, ou automatiquement par « agent-autofix » au premier échec de la CI
# (une seule fois par PR ; ensuite, intervention humaine).
#
#   1. Contexte      : workflow (issue liée, description de la PR, journaux des échecs de la CI,
#                      dernière relecture IA, demandes humaines), et note sur le projet
#   2. Correction    : developer (uniquement les points demandés)
#   3. Vérification  : workflow (sans IA) : tests, lint, build, fichiers non commités ou générés
#   4. Relecture     : reviewer, en lecture seule
#   5. Corrections   : si la relecture demande encore des changements, 2 fois au maximum
#   6. Documentation : reviewer, une fois le code approuvé (docs/ uniquement)
#   7. Publication   : workflow (contrôles, push sur la branche de la PR) => la CI se relance sur le
#                      nouveau commit ; la relecture IA est publiée en commentaire de la PR
#
# Le label est retiré au démarrage : le reposer relance une correction.
"""

FIX_CONTEXT = r"""      - name: Préparer le contexte des agents
        env:
          GH_TOKEN: ${{ github.token }}
          BRANCH_NAME: ${{ github.event.pull_request.head.ref }}
        run: |
          mkdir -p .agent-context
          echo ".agent-context/" >> .git/info/exclude
          # Retirer le label tout de suite : le reposer relancera une correction
          gh api -X DELETE "repos/$REPO/issues/$COMMENT_ON/labels/ai-fix" >/dev/null 2>&1 || true

          ISSUE=$(echo "$BRANCH_NAME" | sed -nE 's#^ai/([0-9]+)-.*#\1#p')
          [ -n "$ISSUE" ] || { echo "::error::Branche inattendue : $BRANCH_NAME"; exit 1; }
          echo "ISSUE_NUMBER=$ISSUE" >> "$GITHUB_ENV"

          gh issue view "$ISSUE" --repo "$REPO" --json number,title,body,comments \
            --jq '"# Issue #\(.number) : \(.title)\n\n\(.body)\n\n## Commentaires\n\n" + ([.comments[] | "### \(.author.login) (\(.createdAt))\n\n\(.body)\n"] | join("\n"))' > .agent-context/issue.md

          gh pr view "$COMMENT_ON" --repo "$REPO" --json title,body \
            --jq '"# Description de la PR (plan initial)\n\n## \(.title)\n\n\(.body)"' > .agent-context/plan.md

          # Retours à traiter : dernière relecture IA + relectures et commentaires des humains (pas des bots)
          gh pr view "$COMMENT_ON" --repo "$REPO" --json reviews,comments --jq '
            "# Retours à traiter sur la PR\n\n## Dernière relecture IA\n\n"
            + (([(.reviews[] | {body, at: .submittedAt}), (.comments[] | {body, at: .createdAt})]
                | map(select(.body | test("Relecture IA"))) | sort_by(.at) | last | .body) // "Aucune")
            + "\n\n## Demandes humaines (relectures et commentaires)\n\n"
            + ([(.reviews[], .comments[])
                | select((.author.login | test("\\[bot\\]$|^github-actions$")) | not)
                | select(.body != "")
                | "### \(.author.login)\n\n\(.body)\n"] | join("\n")
               | if . == "" then "Aucune" else . end)' > .agent-context/review-0.md

          # Échecs de la CI sur le dernier commit de la PR : extraits des journaux des jobs en échec
          # (la relecture officielle « agent-review » est déjà dans review-0.md)
          HEAD_SHA=$(git rev-parse HEAD)
          OUT=.agent-context/ci-failures.md
          echo "# Échecs de la CI sur le commit $HEAD_SHA" > "$OUT"
          RUNS=$(gh run list --repo "$REPO" --commit "$HEAD_SHA" --limit 20 \
                   --json databaseId,workflowName,conclusion \
                   --jq '.[] | select(.conclusion == "failure" and .workflowName != "agent-review") | "\(.databaseId) \(.workflowName)"' || true)
          if [ -z "$RUNS" ]; then
            printf '\nAucun échec de CI sur ce commit.\n' >> "$OUT"
          else
            while read -r RUN_ID NAME; do
              printf '\n## Workflow « %s » (exécution %s)\n\nDernières lignes des étapes en échec :\n\n```\n' "$NAME" "$RUN_ID" >> "$OUT"
              gh run view "$RUN_ID" --repo "$REPO" --log-failed 2>/dev/null | tail -n 200 | cut -c1-400 >> "$OUT" || true
              printf '```\n' >> "$OUT"
            done <<< "$RUNS"
          fi
          echo "Contexte prêt : issue #$ISSUE, $(wc -l < .agent-context/review-0.md) lignes de retours, $(wc -l < "$OUT") lignes d'échecs CI"
"""


def replace_once(text: str, old: str, new: str) -> str:
    count = text.count(old)
    if count != 1:
        raise SystemExit(f"mode fix : texte trouvé {count} fois au lieu d'une : {old[:80]!r}")
    return text.replace(old, new)


def apply(text: str) -> str:
    start = text.index("# Label « ai-dev » sur une issue")
    end = text.index("# Chaque agent a ses propres limites")
    text = text[:start] + FIX_HEADER + "#\n" + text[end:]

    text = replace_once(text, "name: agent-dev\n", "name: agent-fix\n")
    text = replace_once(text, "on:\n  issues:\n    types: [labeled]", "on:\n  pull_request:\n    types: [labeled]")
    text = replace_once(text, "group: agent-dev-issue-${{ github.event.issue.number }}",
                        "group: agent-fix-pr-${{ github.event.pull_request.number }}")
    text = replace_once(
        text,
        "if: github.event.label.name == 'ai-dev' && github.event.issue.pull_request == null",
        "if: >-\n"
        "      github.event.label.name == 'ai-fix' &&\n"
        "      github.event.pull_request.head.repo.full_name == github.repository &&\n"
        "      startsWith(github.event.pull_request.head.ref, 'ai/') &&\n"
        "      !contains(github.event.pull_request.head.ref, '-ios-app-')")
    text = replace_once(text, "      ISSUE_NUMBER: ${{ github.event.issue.number }}\n"
                              "      COMMENT_ON: ${{ github.event.issue.number }}\n",
                        "      COMMENT_ON: ${{ github.event.pull_request.number }}\n")
    text = replace_once(text, "          ref: dev\n", "          ref: ${{ github.event.pull_request.head.ref }}\n")

    start = text.index("      - name: Préparer le contexte des agents\n")
    end = text.index("      # Sans IA : projet, règles, fiches")
    text = text[:start] + FIX_CONTEXT + "\n" + text[end:]
    text = replace_once(text, "- name: Prévenir dans l'issue", "- name: Prévenir dans la PR")
    text = replace_once(text, "🤖 Les agents démarrent", "🛠 Les agents corrigent cette PR")
    text = replace_once(
        text,
        "🤖 #${{ github.event.issue.number }} : les agents démarrent — ${{ github.event.issue.title }}",
        "🛠 PR #${{ github.event.pull_request.number }} : correction par les agents — ${{ github.event.pull_request.title }}")
    text = text.replace("${{ github.event.issue.number }}", "${{ env.ISSUE_NUMBER }}")

    # Pas de nouvelle PR à préparer : la PR existe déjà (le script de publication la retrouve)
    start = text.index("      # Corps de PR construit par le workflow")
    end = text.index("      # =============================================\n      # SAUVEGARDE")
    text = text[:start] + text[end:]

    # Telegram : on parle de la PR ; le bouton « Relancer » (label ai-dev sur l'issue) n'a pas de sens ici
    text = replace_once(text, 'TG_HEAD="#$ISSUE_NUMBER : PR ouverte"', 'TG_HEAD="PR #$COMMENT_ON : corrections publiées"')
    text = text.replace('TG_HEAD="#$ISSUE_NUMBER :', 'TG_HEAD="PR #$COMMENT_ON :')
    text = replace_once(
        text,
        """BUTTONS=$(jq -nc --arg u "$ISSUE_URL" --arg n "$ISSUE_NUMBER" '[[{text: "🔁 Relancer", callback_data: ("launch:" + $n)}, {text: "Voir l’issue", url: $u}]]')""",
        """BUTTONS=$(jq -nc --arg u "${{ github.event.pull_request.html_url }}" '[[{text: "Voir la PR", url: $u}]]')""")
    text = replace_once(text, '✅ PR : $PR_URL (approuvée par la relecture IA après',
                        '✅ Corrections publiées sur $PR_URL (approuvées par la relecture IA après')
    return text
