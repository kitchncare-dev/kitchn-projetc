"""Prépare le dossier de contexte des agents, sans IA, à partir de l'issue et de la documentation du dépôt.

Sans lui, chaque agent partait de son seul prompt et dépensait ses tours à chercher quoi lire ; `routes.md` et
`modele-donnees.md` dépassent en plus ce qu'un agent peut lire en une fois.

    python3 -B build_agent_context.py [--area ios]

Lit   .agent-context/issue.md, .claude/contexte/*.md et docs/
Écrit .agent-context/briefing.md                 mis directement dans le prompt de chaque agent
      .agent-context/dossier-technique.md        routes et tables concernées
      .agent-context/dossier-ecrans.md           pages du site concernées
      .agent-context/dossier-liees.md            ce que les fonctionnalités liées attendent
et la sortie « briefing » dans $GITHUB_OUTPUT.
"""
import argparse
import os
import re
import subprocess
import unicodedata
import uuid
from collections import Counter
from math import log
from pathlib import Path

ROOT = Path.cwd()
OUT = ROOT / ".agent-context"
DOCS = ROOT / "docs"
# Un agent lit au plus 15 000 jetons par fichier (CLAUDE_CODE_FILE_READ_MAX_OUTPUT_TOKENS)
MAX_FILE = 38_000
MAX_BRIEFING = 26_000
MAX_FEATURES = 3
CODE = re.compile(r"\bF(\d{2})[a-z]?\b")
RULE = re.compile(r"\bR(\d{2})\b")


def read(path: Path) -> str:
    return path.read_text(encoding="utf-8") if path.is_file() else ""


def git(*args: str) -> list[str]:
    result = subprocess.run(["git", *args], cwd=ROOT, capture_output=True, text=True, check=False)
    return result.stdout.splitlines()


def short(text: str, size: int) -> str:
    text = text.strip()
    return text if len(text) <= size else text[:size].rsplit(" ", 1)[0] + " […]"


def codes(text: str) -> list[str]:
    return list(dict.fromkeys(f"F{n}" for n in CODE.findall(text)))


def table(text: str, first: str) -> dict[str, list[str]]:
    """Lignes d'un tableau Markdown dont la première cellule suit le motif `first`."""
    rows = {}
    for line in text.splitlines():
        cells = [cell.strip() for cell in line.strip().strip("|").split("|")]
        if line.startswith("|") and re.fullmatch(first, cells[0]):
            rows[cells[0]] = cells
    return rows


def sections(text: str) -> list[tuple[str, str]]:
    """Découpe un document en (titre, contenu), à chaque titre de niveau 2 à 4."""
    found: list[tuple[str, str]] = []
    for block in re.split(r"(?m)^(?=#{2,4} )", text):
        if block.startswith("#"):
            title, _, body = block.partition("\n")
            found.append((title.strip(), body.strip()))
    return found


def field(issue: str, label: str) -> str:
    """Réponse d'un champ du formulaire d'issue (« ### libellé » suivi de la réponse)."""
    match = re.search(rf"(?ms)^### {label}[^\n]*\n(.*?)(?=^#{{2,3}} |\Z)", issue)
    return match.group(1).strip() if match else ""


def words(text: str) -> Counter:
    plain = unicodedata.normalize("NFD", text.lower())
    plain = "".join(c for c in plain if unicodedata.category(c) != "Mn")
    # Racine grossière : « équipements » et « équipement », « planifiée » et « planifier »
    return Counter(w[:7] for w in re.findall(r"[a-z]{4,}", plain))


def guess_features(issue: str, catalog: dict[str, list[str]], sheets: dict[str, str]) -> list[str]:
    """Aucun code dans l'issue (message Telegram) : fonctionnalités dont la fiche partage les mots rares."""
    texts = {}
    for code, cells in catalog.items():
        goal = next((body for title, body in sections(sheets.get(code, "")) if "Objectif" in title), "")
        texts[code] = words(cells[1] + " " + cells[1] + " " + goal)
    spread = Counter(word for text in texts.values() for word in text)
    asked = words(issue)
    scores = {
        code: sum(log(1 + len(texts) / spread[w]) * min(text[w], 2) for w in asked if w in text) / (6 + len(text)) ** 0.5
        for code, text in texts.items()
    }
    best = sorted(scores, key=scores.get, reverse=True)[:MAX_FEATURES]
    return [code for code in best if scores[code] > 0 and scores[code] >= 0.6 * scores[best[0]]]


def find_areas(issue: str, changed: list[str]) -> list[str]:
    answer = field(issue, "Partie concernée").lower()
    text = answer or issue.lower()
    areas = []
    if "api" in text or any(p.startswith("apps/api/") for p in changed):
        areas.append("api")
    if re.search(r"front|apps/web|site|écran|page|bouton", text) or any(p.startswith("apps/web/") for p in changed):
        areas.append("web")
    # Dans le doute, les deux : une demande libre touche souvent un écran et sa route
    return areas or ([] if "documentation" in answer else ["api", "web"])


def capped(parts: list[str], size: int, name: str) -> str:
    """Assemble les parties tant qu'elles tiennent, et dit ce qui manque plutôt que de couper en silence."""
    text, dropped = "", []
    for part in parts:
        if len(text) + len(part) > size:
            heading = next((line for line in part.splitlines() if line.startswith("#")), "partie sans titre")
            dropped.append(heading.lstrip("# "))
            continue
        text += part.rstrip() + "\n\n"
    if dropped:
        text += f"> Écarté de {name} faute de place, à chercher dans `docs/` si ta tâche en dépend : {' ; '.join(dropped)}.\n"
    return text


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--area", choices=["ios"])
    args = parser.parse_args()

    issue = read(OUT / "issue.md")
    changed = git("diff", "--name-only", "origin/dev...HEAD")
    catalog = table(read(DOCS / "fonctionnalites/carte.md"), r"F\d{2}")
    rules = table(read(DOCS / "fonctionnalites/regles-a-valider.md"), r"R\d{2}")
    paths = {f"F{m.group(1)}": p for p in sorted((DOCS / "fonctionnalites").glob("F*.md"))
             if (m := re.match(r"F(\d{2})", p.name))}
    sheets = {code: read(path) for code, path in paths.items()}

    # ---- Fonctionnalités concernées
    title = issue.partition("\n")[0]
    # F30 (applications mobiles) est le cadre de toute tâche iOS, pas son sujet
    known = [c for c in codes(field(issue, "Fonctionnalité ") + " " + title) + codes(issue) if c in catalog]
    main_codes = [c for c in dict.fromkeys(known) if not (args.area and c == "F30")][:MAX_FEATURES]
    guessed = not main_codes
    if guessed:
        main_codes = guess_features(issue, catalog, sheets)
    areas = [args.area] if args.area else find_areas(issue, changed)

    brief = [read(ROOT / ".claude/contexte/projet.md")]
    brief += [read(ROOT / f".claude/contexte/{area}.md") for area in areas]

    # ---- Fonctionnalités : état, fiche, dépendances
    lines = ["# Ta tâche dans le projet", ""]
    if guessed:
        lines += ["> L'issue ne cite aucun code de fonctionnalité : ceux-ci sont **déduits de ses mots**. "
                  "Vérifie dans `docs/fonctionnalites/carte.md` que ce sont les bons.", ""]
    for code in main_codes:
        _, name, priority, status, needs, used_by, *_ = catalog[code]
        sheet = f"`{paths[code].relative_to(ROOT)}`" if code in paths else "pas encore rédigée"
        lines.append(f"- **{code} {name}** ({priority}). Statut : {short(status, 320)}. Fiche : {sheet}. "
                     f"Dépend de : {needs}. Utilisée par : {used_by}.")
    if not main_codes:
        lines.append("- Aucune fonctionnalité reconnue : lis `docs/fonctionnalites/carte.md`, ou pose la question.")
    brief.append("\n".join(lines))

    # ---- Règles métier : ouvertes d'abord
    cited = {f"R{n}" for n in RULE.findall(issue)}
    linked = [r for r, cells in rules.items() if r in cited or set(codes(cells[3])) & set(main_codes)]
    if linked:
        opened = [r for r in linked if not rules[r][4].startswith("tranchée")]
        lines = ["# Règles métier liées", ""]
        for r in opened:
            lines.append(f"- **{r} {rules[r][1]} : OUVERTE.** {rules[r][2]} "
                         "Si la tâche en dépend, pose la question au lieu de choisir.")
        for r in linked:
            if r not in opened:
                lines.append(f"- {r} {rules[r][1]} ({rules[r][4]}) : {short(rules[r][5], 420)}")
        lines += ["", "Texte complet : `docs/fonctionnalites/regles-a-valider.md`."]
        brief.append("\n".join(lines))

    # ---- Code existant : modules, fichiers qui citent la fonctionnalité, derniers changements
    modules = []
    for line in read(DOCS / "architecture/vue-ensemble.md").splitlines():
        if line.startswith("| `") and set(codes(line.rsplit("|", 2)[1])) & set(main_codes):
            modules.append(line.split("`")[1])
    modules = [m for m in dict.fromkeys(modules) if (ROOT / "apps/api/src/modules" / m).is_dir()]
    citing = git("grep", "-lwE", "|".join(main_codes), "--", "apps") if main_codes else []
    citing = [p for p in citing if "/generated/" not in p and "/migrations/" not in p]
    lines = ["# Où est le code", ""]
    if modules:
        lines.append("Modules de l'API : " + ", ".join(f"`apps/api/src/modules/{m}/`" for m in modules) + ".")
    groups = [("Tests existants", [p for p in citing if re.search(r"/test/|/e2e/|spec\.ts$|Tests/", p)], 15),
              ("Site", [p for p in citing if p.startswith("apps/web/") and "/e2e/" not in p], 25),
              ("API, hors de ces modules", [p for p in citing if p.startswith("apps/api/src/") and "spec.ts" not in p
                       and not any(f"/modules/{m}/" in p for m in modules)], 15)]
    for label, found, limit in groups:
        if found:
            rest = f" (et {len(found) - limit} autres)" if len(found) > limit else ""
            lines.append(f"{label} : " + ", ".join(f"`{p}`" for p in found[:limit]) + rest + ".")
    if modules:
        recent = git("log", "-6", "--format=%h %cs %s", "--", *(f"apps/api/src/modules/{m}" for m in modules))
        lines += ["", "Derniers changements de ces modules (`git show <commit>` pour voir comment c'est fait ici) :"]
        lines += [f"- {entry}" for entry in recent]
    if len(lines) > 2:
        brief.append("\n".join(lines))

    brief.append("""# Le reste de ton dossier
À lire avec Read, **avant** de chercher ailleurs :
- `.agent-context/issue.md` : la demande et ses commentaires ;
- la **fiche** de chaque fonctionnalité citée plus haut : ses règles métier font foi ;
- `.agent-context/dossier-technique.md` : routes et tables concernées ;
- `.agent-context/dossier-ecrans.md` : pages concernées, avec leurs boutons (utile aussi pour l'API : qui appelle quoi) ;
- `.agent-context/dossier-liees.md` : ce que les fonctionnalités liées attendent.

`docs/architecture/routes.md` et `modele-donnees.md` sont trop gros pour être lus en entier : cherche dedans avec Grep.
Décisions d'architecture : `docs/architecture/decisions/` ; sommaire par sujet : `docs/index.md`.""")

    # ---- Fonctionnalités liées (les fiches de la tâche se lisent à leur emplacement, citées dans la note)
    parts = ["# Ce que les fonctionnalités liées attendent\n"]
    related = [c for m in main_codes for c in codes(" ".join(catalog[m][4:6])) if c not in main_codes]
    for code in dict.fromkeys(related):
        wanted = [f"### {title.lstrip('# ')}\n{short(body, 2500)}" for title, body in sections(sheets.get(code, ""))
                  if re.search(r"Objectif|prévoir", title)]
        if wanted:
            parts.append(f"## Fonctionnalité liée : {code} {catalog[code][1]}\n" + "\n".join(wanted))

    # ---- Dossier technique
    tech = ["# Dossier technique\n"]
    routes = [line for line in read(DOCS / "architecture/routes.md").splitlines()
              if line.startswith("|") and set(codes(line.split("|")[1])) & set(main_codes)]
    if routes:
        tech.append("## Routes (extrait de `docs/architecture/routes.md`)\n\n"
                    "| F | Méthode | Route | Rôle | Accès | Schéma | Implémentée |\n|---|---|---|---|---|---|---|\n"
                    + "\n".join(short(line, 420) for line in routes))
    current = ""
    for heading, body in sections(read(DOCS / "architecture/modele-donnees.md")):
        if heading.startswith("### "):
            current = heading
        if set(codes(heading + " " + current)) & set(main_codes):
            tech.append(f"{heading} (extrait de `modele-donnees.md`)\n{short(body, 5000)}")
    found = []
    for page in sorted((DOCS / "web").glob("pages-*.md")):
        for heading, body in sections(read(page)):
            ranks = [main_codes.index(c) for c in codes(heading) if c in main_codes]
            if ranks:
                text = f"{heading} (extrait de `{page.relative_to(ROOT)}`)\n{short(body, 6000)}"
                found.append((min(ranks), text))
    # Les écrans de la première fonctionnalité passent d'abord si la place manque (tri stable)
    screens = ["# Écrans concernés\n"] + [text for _, text in sorted(found, key=lambda item: item[0])]

    OUT.mkdir(exist_ok=True)
    briefing = capped(brief, MAX_BRIEFING, "la note")
    (OUT / "briefing.md").write_text(briefing, encoding="utf-8")
    dossiers = {"dossier-technique.md": tech, "dossier-ecrans.md": screens, "dossier-liees.md": parts}
    for name, content in dossiers.items():
        (OUT / name).write_text(capped(content, MAX_FILE, "ce dossier"), encoding="utf-8")

    if output := os.environ.get("GITHUB_OUTPUT"):
        end = f"FIN_{uuid.uuid4().hex}"
        with open(output, "a", encoding="utf-8") as stream:
            stream.write(f"briefing<<{end}\n{briefing}\n{end}\n")
    print(f"Fonctionnalités : {', '.join(main_codes) or 'aucune'}{' (déduites)' if guessed else ''} ; "
          f"parties : {', '.join(areas) or 'documentation'} ; règles : {', '.join(linked) or 'aucune'}")
    for name in ("briefing.md", *dossiers):
        print(f"  {name} : {(OUT / name).stat().st_size} octets")


if __name__ == "__main__":
    main()
