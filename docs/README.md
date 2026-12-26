# Base de connaissance du projet

Ce dossier décrit le projet dans son ensemble : ce qu'on construit, pour qui, quelles fonctionnalités existent ou sont prévues, et comment elles dépendent les unes des autres.
Les agents IA le lisent avant de planifier ou de coder, pour qu'en développant une fonctionnalité A ils prévoient ce dont la fonctionnalité B aura besoin (données, routes, écrans), **sans développer B à l'avance**.

## Sommaire

| Dossier / fichier | Contenu | Qui le modifie |
|---|---|---|
| `index.md` | **Index de lecture** : quoi lire selon ce qu'on cherche | Humain, agents |
| `produit/vision.md` | Problème résolu, public cible, proposition de valeur | **Humain uniquement** |
| `produit/personas.md` | Utilisateurs types et leurs besoins | **Humain uniquement** |
| `produit/glossaire.md` | Termes métier et leur nom dans le code | **Humain uniquement** |
| `fonctionnalites/carte.md` | Liste de toutes les fonctionnalités, statut, dépendances, ordre | Humain, agents (statut) |
| `fonctionnalites/regles-a-valider.md` | Règles métier encore ouvertes : à ne jamais coder par hypothèse | Humain |
| `fonctionnalites/_modele.md` | Modèle à copier pour chaque fiche de fonctionnalité | Humain |
| `fonctionnalites/<code>-<nom>.md` | Une fiche par fonctionnalité | Humain, agents |
| `web/README.md`, `web/espaces.md`, `web/pages-*.md` | Front : plan du site, pages, boutons et routes appelées, choix de l'espace (restaurateur, technicien, administration) | Humain, agents |
| `architecture/vue-ensemble.md` | Schéma d'ensemble, principes, organisation de l'API en modules et du front | Humain, agents |
| `architecture/routes.md` | Catalogue de toutes les routes de l'API, avec leur état (schéma, implémentation) | Humain, agents |
| `architecture/securite.md` | Rôles, permissions, isolation des organisations, audit, mesures obligatoires | Humain, agents |
| `architecture/modele-donnees.md` | Conventions de la base, tables actuelles et prévues | Humain, agents |
| `architecture/api.md` | Conventions des routes de l'API | Humain, agents |
| `architecture/allegement-releves-proposition.md` | Alléger les relevés périodiques du front (acceptée et faite, ADR 0027) : coût par écran avant, choix faits | Humain |
| `architecture/temps-reel-mise-en-service.md` | Allumer le temps réel (SSE) : alerte de latence à adapter, variables, coût, vérification, retour en arrière | Humain |
| `architecture/performance-requetes.md` | Règles pour alléger les requêtes et les données envoyées (pages, agrégats, chargement à la demande, cache) | Humain, agents |
| `architecture/tests-de-charge.md` | Tests de charge k6 en dev : procédure (agent SRE, paliers, relevés), scripts dans `apps/api/load/` | Humain |
| `architecture/tests-parcours.md` | Tests de parcours dans un navigateur, contre les régressions des écrans | Humain, agents |
| `architecture/procedures-incident.md` | Fiches d'incident pour l'humain : lenteur, 5xx, connexions de la base, 429, file vidéo, antivirus | Humain |
| `architecture/chantiers-techniques.md` | Chantiers d'infrastructure et de socle à venir (hors carte des fonctionnalités) | Humain, agents |
| `architecture/cartes/` | Cartes visuelles : chaîne complète, infrastructure, déploiement, supervision, agent SRE | Humain, agents |
| `architecture/aiops/guide.md` | Agent SRE : fonctionnement, liste des runbooks, alertes couvertes, limites | Humain, agents |
| `architecture/aiops/README.md` | Agent SRE (AIOps) : feuille de route, phases, MVP et suivi (chantier T03) | Humain, agents |
| `architecture/decisions/` | Un fichier par décision importante (ADR) | Humain, agents (sur proposition) |

## Règles de mise à jour

1. **`produit/` est réservé à l'humain.** Les agents n'ont pas le droit d'y écrire (bloqué dans `.claude/settings.json`). S'ils constatent une incohérence, ils la signalent dans la PR.
2. **Une PR qui change le comportement met à jour la doc dans la même PR** : fiche de la fonctionnalité (statut, routes, données), `carte.md` (statut), `architecture/routes.md` (colonnes Schéma et Implémentée), `modele-donnees.md` si le schéma change, `api.md` si une convention change. Dans le pipeline des agents, **c'est le reviewer qui fait cette mise à jour, une fois le code validé**.
3. Le reviewer documente ce que le code fait réellement, après l'avoir vérifié dans le code et les migrations ; l'humain qui fusionne la PR contrôle la doc avec le reste.
4. Les fiches suivent **toujours** le modèle `fonctionnalites/_modele.md`.
5. Une information n'est écrite qu'à un seul endroit : les autres fichiers y font référence par un lien.
6. Statuts possibles d'une fonctionnalité : `prévue`, `en cours`, `faite`, `abandonnée`.

## Graphe du code (graphify)
Le graphe (`graphify-out/graph.json`, `GRAPH_REPORT.md`…) **n'est pas commité** : il se reconstruit à partir du code avec `graphify update .` (quelques secondes, sans coût d'API), au démarrage de chaque session Claude Code (hook `SessionStart` de `.claude/settings.json`) et après chaque modification du code. Commité, il était régénéré en entier par chaque branche et entrait en conflit à chaque fusion.

Seul `graphify-out/cache/semantic/` est suivi : l'extraction par LLM (payante), un fichier par contenu, ajouté et jamais modifié, donc sans conflit. Une reconstruction ne reprend que les documents dont l'extraction est encore à jour, et pas les noms des communautés : pour les retrouver, `/graphify --update` (coût en jetons), puis commiter les nouveaux fichiers du cache sémantique. Les agents de GitHub Actions n'ont pas graphify : ils lisent les fichiers directement.

Sur un poste, à la main : `graphify update .` après un `git pull`.

## Contexte donné aux agents
Dans GitHub Actions, chaque agent reçoit dans sa consigne le projet en une page et les règles de sa partie (`.claude/contexte/`, réservé à l'humain), puis un dossier sur sa tâche : règles métier liées, routes, tables, écrans, code existant. Il est assemblé sans IA par `.github/scripts/build_agent_context.py`, **à partir de cette documentation** : une fiche, une ligne de `carte.md` ou un code `F<XX>` dans un titre mal tenus donnent un mauvais contexte.

Pour essayer sur une issue, sans rien lancer : écrire son texte dans `.agent-context/issue.md` (dossier ignoré par git), puis `python3 -B .github/scripts/build_agent_context.py`.

## Ordre de lecture pour un agent

1. Ce fichier.
2. `fonctionnalites/carte.md`.
3. La fiche de la fonctionnalité concernée par l'issue, puis celles des fonctionnalités qui **dépendent** d'elle (colonne « Utilisée par »).
4. `fonctionnalites/regles-a-valider.md` : si une règle dont dépend la tâche est ouverte, poser la question.
5. `architecture/vue-ensemble.md`, puis `architecture/modele-donnees.md`, `architecture/api.md` et `architecture/securite.md` si la tâche touche la base ou l'API.
6. `produit/glossaire.md` pour nommer correctement les choses dans le code.
