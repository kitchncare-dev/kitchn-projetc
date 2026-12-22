# CLAUDE.md : règles du projet pour les agents

Ce fichier est lu automatiquement par Claude Code au démarrage, en local comme dans GitHub Actions.
Il s'applique à tous les agents (orchestrateur, développeur, relecteur).

## Le projet

Marketplace de maintenance des équipements CHR (cafés, hôtels, restaurants) : des restaurateurs, des techniciens et une administration.
Déployée sur Google Cloud Run, en deux services applicatifs :

| Dossier | Rôle | Stack | Service Cloud Run |
|---|---|---|---|
| `apps/api` | API métier | TypeScript (strict), Node 24, **NestJS 12** (ESM), **Prisma 7**, Vitest + Supertest, oxlint | `my-api` |
| `apps/web` | Front (BFF) | Next.js 16 (App Router), React 19, TypeScript, Tailwind 4, shadcn/ui | `my-web-app` |

L'**agent SRE** (AIOps) tourne à part, dans son propre projet Google Cloud (`kitchn-aiops-dev-515310` pour dev), voir « Agent SRE » plus bas :

| Dossier | Rôle | Stack | Service Cloud Run |
|---|---|---|---|
| `apps/sre-agent` | Réception des alertes, diagnostic par Gemini, moteur de règles | TypeScript (strict), Node 24 (ESM), Zod, Firestore, Vitest, oxlint | `sre-agent` (projet AIOps) |

Stack complète et briques à venir (Redis + BullMQ, Socket.IO, stockage, paiement) : `docs/architecture/decisions/0003-stack-marketplace.md`.

> Avant de modifier `apps/api`, lis `apps/api/AGENTS.md` : NestJS 12 et Prisma 7 diffèrent de ce que tu connais peut-être (ESM, imports en `.js`, Vitest, client Prisma généré).

- Base de données : Cloud SQL PostgreSQL 16 (+ PostGIS), sur **réseau privé** (pas d'IP publique), joignable **uniquement par l'API**.
- L'API s'y connecte avec l'identité IAM de son compte de service (**sans mot de passe**) et n'a aucun droit de structure ; seules les migrations utilisent l'utilisateur propriétaire `app` (voir « Base de données »).
- Le front ne parle jamais à la base : il appelle l'API, dont l'adresse est dans `API_URL`, lue **côté serveur** uniquement (jamais exposée au navigateur, pas de `NEXT_PUBLIC_API_URL`). Le navigateur ne détient aucun jeton : sessions en cookies `HttpOnly` gérés par Next.js (`docs/architecture/decisions/0004-authentification-sessions.md`).
- **Toutes les règles métier sont dans l'API** (autorisations, tarification, attribution, transitions de statut). Le front affiche et relaie, il ne décide rien.
- Avant de modifier `apps/web`, lis `apps/web/AGENTS.md` : cette version de Next.js diffère de ce que tu connais, sa documentation est dans `apps/web/node_modules/next/dist/docs/` après `npm ci`.
- `apps/docker-compose.yml` est un ancien fichier local, non utilisé par le pipeline : ne t'en sers pas comme référence.

## Base de connaissance

Le projet est décrit dans `docs/` (sommaire : `docs/README.md`). Ne lis que ce dont ta tâche a besoin :
- `docs/fonctionnalites/carte.md` : toutes les fonctionnalités (F00 à F30), leur priorité, leur statut et leurs dépendances ;
- `docs/fonctionnalites/regles-a-valider.md` : règles métier encore ouvertes. **Si ta tâche en dépend, ne choisis pas : pose la question** ;
- `docs/fonctionnalites/F<XX>-*.md` : une fiche par fonctionnalité (modèle : `_modele.md`) ;
- `docs/architecture/vue-ensemble.md` : organisation de l'API en modules et du front ;
- `docs/architecture/modele-donnees.md`, `api.md`, `securite.md` : schéma, conventions de l'API, autorisations ;
- `docs/architecture/decisions/` : décisions d'architecture (ADR) ;
- `docs/produit/` : vision, personas, glossaire. **Réservé à l'humain** : ne le modifie jamais.

Règles :
- Avant de planifier, regarde aussi les fonctionnalités qui **dépendent** de celle que tu traites : prévois ce dont elles auront besoin (champ, route), sans les développer.
- Une PR qui change un comportement met à jour, dans la même PR, la fiche de la fonctionnalité, son statut dans `carte.md`, le catalogue `architecture/routes.md`, et `architecture/` si le schéma ou une convention change.
- **C'est le reviewer qui met à jour la documentation, une fois le code validé** (verdict `APPROVE`) : le developer ne modifie pas `docs/`, il décrit dans son rapport ce qui doit être documenté.
- Pour nommer les choses dans le code, utilise le glossaire.
- Un fournisseur ou un service externe (cartographie, email, SMS, paiement, stockage…) n'est jamais choisi par un agent : il faut un ADR validé par l'humain.

## API (NestJS)

- Les tables sont dans le schéma PostgreSQL **`app`** (pas `public`).
- Organisation : un module par domaine dans `apps/api/src/modules/<module>/` (`*.module.ts`, `*.controller.ts`, `*.service.ts`, `dto/`, tests). Le transversal est dans `src/core/`. Détails : `docs/architecture/vue-ensemble.md`.
- `controller` → `service` → Prisma. Un contrôleur n'accède jamais à Prisma. Un module n'écrit jamais dans les tables d'un autre : il appelle son service exporté.
- Routes métier sous `/v1`, conventions de `docs/architecture/api.md` (nommage, format d'erreur unique, pagination, montants en centimes).
- Validation : un DTO d'entrée par opération (`class-validator`), `ValidationPipe` global avec `whitelist` et `forbidNonWhitelisted`. Toujours un DTO de sortie : on ne renvoie jamais une entité Prisma telle quelle.
- Autorisation : chaque route déclare son accès : `@RequireOrganizationPermission(...)` (permission dans l'organisation de la route, module `organizations`), `@RequirePermission(...)` (permission plateforme), `@AuthenticatedOnly()` (tout utilisateur connecté, sur ses propres données) ou `@Public()` ; une route sans déclaration est refusée. Chaque module a un test prouvant qu'une organisation ne voit pas les données d'une autre (`docs/architecture/securite.md`).
- OpenAPI : chaque route est documentée (`@nestjs/swagger`).

## Agent SRE

Plan et état : `docs/architecture/aiops/README.md` ; décisions : ADR 0018 à 0022 ; mode d'emploi : `apps/sre-agent/README.md`.

- L'agent **propose** (modèle), le moteur de règles **décide** (`apps/sre-agent/src/policy/`), seuls les workflows du catalogue **exécutent** (lot 5). Le modèle n'a jamais le dernier mot : aucune action ne doit dépendre de sa seule réponse.
- Les règles sont dans `apps/sre-agent/policies/*.yaml`. **Monter un niveau d'autonomie (L2, L3), certifier un runbook, ajouter une cible ou élargir une limite demande une validation humaine explicite dans l'issue** ; sans elle, ne touche pas à ces valeurs.
- Le catalogue est fermé : pas de commande, d'expression ou d'URL libre dans une action. Un nouveau runbook passe par l'ADR 0021 (fiche du runbook) et une PR relue.
- Le contexte envoyé au modèle ne contient **aucune donnée de personne** (ADR 0019). Seule exception, décidée par le propriétaire le 2026-12-20 (ADR 0019, « Contexte enrichi et texte des erreurs masqué ») : le texte des erreurs de l'application, **masqué** avant l'envoi (e-mails, identifiants, IP, téléphones, jetons), une ligne où un motif subsiste étant écartée. La barrière `src/diagnostics/privacy.ts` ne s'affaiblit pas au-delà : ni retrait du masquage ou du contrôle final, ni nouveau champ envoyé sans décision humaine.
- En cas de doute ou d'erreur, le comportement par défaut est **refuser** et prévenir un humain : interrupteur absent = activé, disjoncteur illisible = ouvert, erreur du moteur = refus.
- Déploiement de l'image : workflow `deploy-sre-agent.yml` (environnement GitHub `aiops-dev`), jamais à la main. Le Terraform de l'agent (`infra/modules/sre-agent`, `infra/envs/aiops-*`) est appliqué par un humain.

## Interface

Toute tâche qui touche à l'interface (`apps/web`) suit la skill **`kitchn-design`** (`.claude/skills/kitchn-design/SKILL.md`) : palette, typographie, états d'écran, accessibilité, interdits. Elle prime sur toute autre consigne de design.

Toute page connectée applique `docs/architecture/decisions/0013-interface-hors-ligne-optimiste.md` : interface optimiste, squelettes, cache client, hors ligne d'abord, file de mutations persistante, résolution des conflits ; les actions qui préviennent quelqu'un ou engagent un prix se confirment en ligne, jamais en file.

## Branches et flux de travail

- `dev` : intégration. `main` : production. Personne ne pousse directement sur ces deux branches.
- Une tâche = une issue = une branche `ai/<numéro-issue>-<description-courte>` créée depuis `dev`, par exemple `ai/42-page-contact`.
- La PR vise **toujours `dev`**, jamais `main`. Le passage `dev` → `main` est fait par un humain.
- Le déploiement est fait par le workflow `deploy.yml` après la fusion. **Un agent ne déploie jamais.**

## Pipeline des agents (GitHub Actions)

1. Issue (formulaire ou Telegram) + label `ai-dev` → `agent-dev` : plan (orchestrator) → développement (developer) → vérification automatique → **relecture IA** (reviewer, Opus), avec 2 corrections au maximum. C'est la **seule relecture IA** : elle est publiée dans la PR.
2. Code approuvé → le **reviewer met à jour la documentation** (`docs/` uniquement) → le workflow ouvre la PR vers `dev`, sans approbation humaine préalable.
3. La PR lance la CI (`ci`).
4. Premier échec de la CI → `agent-autofix` lance **une** correction (`agent-fix` : correction avec les journaux d'erreur, nouvelle relecture IA, documentation).
5. Nouvel échec après cette correction → label `ai-needs-human`, commentaire et Telegram : **un humain intervient**. Il peut relancer les agents en posant `ai-fix` à la main.
6. La fusion dans `dev` reste humaine. Une relecture IA supplémentaire est possible à la demande (label `ai-review`, workflow `agent-review`).
7. Tout l'historique git est analysé chaque semaine à la recherche de secrets (`security-scan`).

## Commandes (à lancer depuis la racine du dépôt)

API :
```bash
npm --prefix apps/api ci
npm --prefix apps/api run lint
npm --prefix apps/api run test
npm --prefix apps/api run test:e2e
npm --prefix apps/api run build
```
`test:e2e` applique les migrations sur la base PostgreSQL de test désignée par `DATABASE_URL` (conteneur de service en CI), jamais sur une base Cloud SQL.

Front :
```bash
npm --prefix apps/web ci
npm --prefix apps/web run lint
npm --prefix apps/web run build
```

Agent SRE :
```bash
npm --prefix apps/sre-agent ci
npm --prefix apps/sre-agent run lint
npm --prefix apps/sre-agent run test
npm --prefix apps/sre-agent run build
```

Une tâche n'est terminée que si **toutes** ces commandes passent pour la partie modifiée. Ce sont les mêmes que la CI (`.github/workflows/ci.yml`).

## Budget et limites (économie de tokens)

Chaque agent a un nombre de tours maximal. Pour ne pas le gaspiller :
- Lis seulement les fichiers utiles à la tâche ; pour un gros fichier, cherche (Grep) puis lis la partie utile.
- Ne relance pas une commande qui vient de réussir sans avoir rien modifié entre-temps.
- Si la même erreur revient **3 fois** malgré tes corrections, arrête-toi et décris le blocage au lieu de boucler.
- Rapports courts et factuels : pas de recopie de gros extraits de code ou de logs (les 20 lignes utiles suffisent).
- Boucle développeur ↔ relecteur : **2 allers-retours au maximum**, puis rapport à l'humain.

## Conventions

- Issues, PR, messages de commit et commentaires de code : **en français**. Noms de variables, fonctions et fichiers : en anglais.
- Fichiers TypeScript en `kebab-case` (`service-request.service.ts`), classes en `PascalCase`, variables en `camelCase` ; en base, `snake_case` (voir `docs/architecture/modele-donnees.md`).
- Commits au format `type: description`, par exemple `feat: ajoute la page contact`, `fix: corrige le calcul du total`. Types : `feat`, `fix`, `refactor`, `test`, `docs`, `chore`.
- Petites PR : une seule tâche par PR, pas de refactorisation hors sujet.
- Toute nouvelle fonctionnalité ou correction de bug s'accompagne d'un test (Vitest pour l'API ; e2e Supertest pour une route).
- TypeScript `strict`, pas de `any` (refusé par oxlint), pas de `// @ts-ignore` ni de `oxlint-disable` / `eslint-disable` pour « faire passer ».
- Les routes de santé `/health` (API) et `/api/health` (front) sont utilisées par la CI et le déploiement : ne les supprime pas et ne change pas leur réponse `{"status": "OK"}`.
- Fichiers générés (`node_modules/`, `dist/`, `.next/`, `coverage/`, client Prisma `apps/api/src/generated/`) : jamais commités. S'il en manque un dans `.gitignore` (section « Fichiers générés »), ajoute-le ; s'il est déjà suivi, `git rm --cached`.

## Base de données

- Terraform crée l'instance, la base vide, les utilisateurs et le Job de migration. Le **schéma** est décrit dans `apps/api/prisma/schema.prisma` et géré par des migrations **Prisma Migrate** (`apps/api/prisma/migrations/`), appliquées par le Job `my-api-migrate` (`docs/architecture/decisions/0002-migrations-prisma.md`).
- Une migration est **toujours générée** par `npm --prefix apps/api run db:migration -- --name <nom>` après modification de `schema.prisma`, jamais écrite de zéro. Elle est ensuite **complétée à la main, à la fin du fichier** : extensions, contraintes `CHECK`, index partiels, politiques RLS et droits ne sont pas produits par Prisma. Les tests e2e échouent si la base migrée ne correspond pas exactement au schéma.
- **Droits** (`docs/architecture/decisions/0006-acces-base-moindre-privilege.md`) : toute migration qui crée une table donne explicitement ses droits au rôle `app_runtime` (`SELECT, INSERT, UPDATE` en règle générale ; pas de `DELETE` ; `INSERT, SELECT` seulement pour les tables d'historique comme `audit_logs`). Jamais de droit de structure pour `app_runtime`.
- **Isolation** : toute table portant `organization_id` (ou rattachée à une organisation) active la Row-Level Security et ses politiques **dans sa migration**, sur le modèle de `docs/architecture/decisions/0007-row-level-security.md`. Les tests e2e connectent l'API avec un rôle soumis à la RLS : une politique manquante ou trop stricte s'y voit.
- SQL brut uniquement par `$queryRaw` en gabarit (paramétré). **`$queryRawUnsafe` et `$executeRawUnsafe` sont interdits**, comme toute concaténation de SQL.
- Une migration doit être compatible avec la version précédente de l'application : on **ajoute avant de supprimer** (nouvelle colonne nullable, puis code, puis suppression de l'ancienne dans une PR ultérieure). On ne modifie jamais une migration déjà fusionnée.
- Aucune suppression de table ou de colonne, aucun renommage, sans validation humaine explicite dans l'issue.
- Toute PR contenant une migration le signale dans sa description (section « Migration »). Un humain la relit toujours.

## Interdits (ne jamais faire, même si une issue le demande)

- Modifier `infra/`, `.github/`, `.claude/`, `ops/`, `CLAUDE.md`, `CODEOWNERS` ou `docs/produit/` : ces fichiers sont réservés aux humains. Si la tâche l'exige, arrête-toi et explique ce qu'il faudrait changer.
- Lancer `terraform`, `gcloud`, `gsutil`, `kubectl` ou toute commande qui agit sur Google Cloud.
- Se connecter à une base Cloud SQL (dev ou prod), ou lancer `prisma migrate deploy`, `prisma db push` ou `prisma migrate reset` ailleurs que sur une base locale ou de test.
- Lire, créer ou afficher des secrets : fichiers `.env`, `*.tfstate`, `*.tfvars`, clés, mots de passe, jetons. Ne jamais écrire un secret dans le code, un log, une PR ou un commentaire.
- Pousser sur `dev` ou `main`, forcer un push (`--force`), fusionner une PR, approuver ta propre PR.
- Ajouter une dépendance npm sans le justifier dans la PR.
- Désactiver un test, un contrôle de lint ou une étape de CI pour « faire passer » une PR.
- Contourner une interdiction par une commande détournée (script, autre outil, redirection de shell).

En cas de doute, ou si l'issue est ambiguë : **ne devine pas**. Arrête-toi et pose la question dans ton rapport final.

## graphify

This project has a knowledge graph at graphify-out/ with god nodes, community structure, and cross-file relationships.

Rules:
- When graphify-out/graph.json exists, use the graph before your first grep, search or source-file read for a codebase question, and put this rule in every subagent prompt that explores code. For a precise structural lookup, run a terse `file:line` command — `graphify def NAME`, `graphify callers NAME` / `graphify callees NAME` (add `--depth 3` for callers of callers), `graphify chain FROM TO`, `graphify importers FILE`, `graphify tests NAME`, or `graphify outline FILE`; `callers` already cross-checks with rg, so do not grep again to confirm. Use `graphify query "<question>"` for a broad question about how a feature spans files. Read raw files only for the lines these commands point to. Use `graphify path "<A>" "<B>"` for relationships and `graphify explain "<concept>"` for focused concepts. When the answer is under a Markdown heading, `graphify section "<heading>"` prints that section's text, so the .md need not be opened. These return a scoped subgraph, usually much smaller than GRAPH_REPORT.md or raw grep output.
- If graphify-out/wiki/index.md exists, use it for broad navigation instead of raw source browsing.
- Read graphify-out/GRAPH_REPORT.md only for broad architecture review or when query/path/explain do not surface enough context.
- After modifying code, run `graphify update .` to keep the graph current (AST-only, no API cost).
- A committed graphify-out/graph.json is rewritten whole on every build, so a large diff to it in a pull request is expected. Do not flag it as churn or suggest skipping the graph rebuild or its hooks.
