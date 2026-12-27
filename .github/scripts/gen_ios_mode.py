"""Adaptations pour l'application iPhone : même pipeline que les autres agents, sur une machine macOS avec Xcode.

    agent-ios      label « ai-ios » sur une issue          (à partir du mode « dev »)
    agent-ios-fix  label « ai-fix » sur une PR iPhone       (à partir du mode « fix »)

Les branches s'appellent ai/<issue>-ios-app-… : c'est ce qui oriente « ai-fix » vers macOS ou Linux, posé à la main
ou par agent-autofix. Machine séparée car la base PostgreSQL des autres agents tourne dans un conteneur, que macOS
n'offre pas. Utilisé par gen_agent_dev.py, après gen_fix_mode.py.
"""
import re

from gen_fix_mode import replace_once

BRANCH = "ios-app"
VERIFY = "Bash(bash apps/ios/scripts/verify.sh *)"

PREPARE = """      # bash 3.2, livré avec macOS, est trop ancien pour les scripts communs ; Gitleaks remplace son image Docker
      - name: Outils
        run: brew install --quiet bash gitleaks

      - name: Vérifier que l'application est là
        run: |
          [ -f apps/ios/scripts/verify.sh ] || { echo "::error::apps/ios absente de cette branche."; exit 1; }
          xcodebuild -version

      # Une première compilation : elle prouve que la base est saine, et l'agent n'attend plus que la sienne
      - name: Compiler l'application avant de lancer les agents
        timeout-minutes: 25
        run: bash apps/ios/scripts/verify.sh build

"""

CAPTURES = """      - name: Joindre les captures d'écran
        if: always() && steps.save.outputs.saved == 'true'
        uses: actions/upload-artifact@v4
        with:
          name: captures
          path: apps/ios/build/captures
          if-no-files-found: ignore
          retention-days: 3

"""

COPY = """          git show origin/dev:.github/scripts/publish-captures.sh > "$RUNNER_TEMP/publish-captures.sh"
          git show origin/dev:.github/scripts/changed-captures.py > "$RUNNER_TEMP/changed-captures.py"
"""

# Dans la PR si elle est ouverte, sinon dans l'issue : on voit aussi où en est un travail bloqué ou refusé
SHOW_CAPTURES = """      - name: Afficher les captures dans la PR ou l'issue
        if: always() && steps.save.outputs.saved == 'true'
        continue-on-error: true
        env:
          GH_TOKEN: ${{ github.token }}
          PR_URL: ${{ steps.pr.outputs.url }}
          FALLBACK: ${{ github.event.pull_request.number || github.event.issue.number }}
          CAPTURES: apps/ios/build/captures
          SOURCE: Travail de l'agent
          RUN_URL: ${{ github.server_url }}/${{ github.repository }}/actions/runs/${{ github.run_id }}
        run: |
          NUMBER="${PR_URL##*/}"
          NUMBER="${NUMBER:-$FALLBACK}" bash "$RUNNER_TEMP/publish-captures.sh"

"""


def cut(text: str, start: str, end: str, new: str = "") -> str:
    """Remplace ce qui va de `start` (compris) à `end` (exclu)."""
    first = text.index(start)
    return text[:first] + new + text[text.index(end, first):]


def apply(text: str, mode: str) -> str:
    fix = mode == "fix"
    name = "agent-ios-fix" if fix else "agent-ios"
    text = replace_once(text, f"name: agent-{mode}\n", f"name: {name}\n")
    text = replace_once(text, "(et gen_fix_mode.py)", "(gen_fix_mode.py et gen_ios_mode.py)" if fix else "(et gen_ios_mode.py)")
    if fix:
        text = replace_once(text, "# Label « ai-fix » sur une PR ai/* =>", "# Application iPhone : label « ai-fix » sur une PR ai/*-ios-app-* =>")
        text = replace_once(text, "!contains(github.event.pull_request.head.ref, '-ios-app-')", "contains(github.event.pull_request.head.ref, '-ios-app-')")
        text = replace_once(text, "group: agent-fix-pr-", "group: agent-ios-fix-pr-")
    else:
        text = replace_once(text, "# Label « ai-dev » sur une issue", "# Application iPhone (apps/ios), sur une machine macOS : label « ai-ios » sur une issue")
        text = replace_once(text, "github.event.label.name == 'ai-dev'", "github.event.label.name == 'ai-ios'")
        text = replace_once(text, "group: agent-dev-issue-", "group: agent-ios-issue-")
        text = replace_once(text, 'BRANCH="ai/${ISSUE_NUMBER}-${SLUG}"', f'BRANCH="ai/${{ISSUE_NUMBER}}-{BRANCH}-${{SLUG}}"')
        # Le bouton « Relancer » de Telegram pose le label ai-dev : il lancerait les agents du site
        text = replace_once(text, """BUTTONS=$(jq -nc --arg u "$ISSUE_URL" --arg n "$ISSUE_NUMBER" '[[{text: "🔁 Relancer", callback_data: ("launch:" + $n)}, {text: "Voir l’issue", url: $u}]]')""",
                            """BUTTONS=$(jq -nc --arg u "$ISSUE_URL" '[[{text: "Voir l’issue", url: $u}]]')""")
        text = replace_once(text, "Réponds à ce message, puis Relancer.", "Réponds à ce message, puis retire et remets le label ai-ios.")

    text = replace_once(text, "le label \\`ai-dev\\`", "le label \\`ai-ios\\`")

    # ---- Machine : Xcode, sans base ni paquets npm ; la compilation et le simulateur y sont lents
    text = replace_once(text, "    runs-on: ubuntu-latest\n    timeout-minutes: 120\n", "    runs-on: macos-26\n    timeout-minutes: 300\n")
    text = cut(text, "\n    # Base PostgreSQL 16 jetable", "\n    env:\n")
    text = cut(text, "      # Base de test du job uniquement", "\n    steps:\n")
    text = cut(text, "      - uses: actions/setup-node@v4\n", "      - name: Préparer le contexte des agents\n", PREPARE)
    text = text.replace("        timeout-minutes: 40\n", "        timeout-minutes: 75\n")
    text = replace_once(text, 'run: python3 -B "$RUNNER_TEMP/build_agent_context.py"', 'run: python3 -B "$RUNNER_TEMP/build_agent_context.py" --area ios')

    # ---- Agents : le développeur iOS, avec la seule commande de vérification de l'application
    text = text.replace("--agent developer\n", "--agent ios-developer\n")
    text = re.sub(r"Bash\(npm [^)]*\)(,Bash\(npm [^)]*\))*", VERIFY, text)
    text = text.replace("Les dépendances sont installées :\n            ne lance ni `npm install` ni `npm ci`. Commite",
                        "L'application a déjà été compilée\n            une fois. Vérifie avec `bash apps/ios/scripts/verify.sh`. Commite")
    text = text.replace("(tests, lint, build, fichiers", "(compilation, tests, captures d'écran, fichiers")
    text = text.replace("Ne relance pas ces commandes si elles sont passées.",
                        "Ne relance pas ces commandes si elles sont passées ;\n"
                        "            - les captures d'écran des parcours : `apps/ios/build/captures/`, à ouvrir avec Read.")
    if fix:
        text = replace_once(text, "(une base PostgreSQL de test est disponible via DATABASE_URL)", "(`bash apps/ios/scripts/verify.sh test` ou `ui`)")

    text = replace_once(text, "      - name: Joindre le travail à l'exécution\n", CAPTURES + "      - name: Joindre le travail à l'exécution\n")
    anchor = '          git show origin/dev:.github/scripts/build_agent_context.py > "$RUNNER_TEMP/build_agent_context.py"\n'
    text = replace_once(text, anchor, anchor + COPY)
    report = "      # =============================================\n      # COMPTE RENDU (issue + Telegram)\n"
    text = replace_once(text, report, SHOW_CAPTURES + report)
    for left in ("npm ", "postgres", "DATABASE_URL", "ai-dev"):
        if left in text:
            raise SystemExit(f"mode iOS : « {left.strip()} » reste dans {name}")
    return text
