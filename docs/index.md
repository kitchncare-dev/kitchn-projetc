# Index de la documentation

Point d'entrée pour lire la documentation. Les règles de mise à jour (qui modifie quoi) sont dans `README.md`.

## Par où commencer
| Je veux… | Lire |
|---|---|
| Comprendre le produit | `produit/vision.md`, `produit/personas.md`, `produit/glossaire.md` |
| Savoir ce qui est fait et ce qui reste | `fonctionnalites/carte.md` |
| Connaître une fonctionnalité en détail | la fiche `fonctionnalites/F<XX>-*.md` (liste ci-dessous) |
| Savoir quelles décisions produit sont encore ouvertes | `fonctionnalites/regles-a-valider.md` |
| Voir les pages du site, leurs boutons et ce qu'ils appellent | `web/README.md` |
| Connaître les règles de design du site | `web/direction-artistique.md` (et la skill `kitchn-design`) |
| Comprendre comment le site distingue restaurateur, technicien et administration | `web/espaces.md` |
| Comprendre l'architecture | `architecture/vue-ensemble.md` |
| Trouver une route de l'API | `architecture/routes.md` (conventions : `architecture/api.md`) |
| Comprendre la base de données | `architecture/modele-donnees.md` |
| Comprendre les droits et l'isolation des organisations | `architecture/securite.md` |
| Connaître les chantiers techniques à venir | `architecture/chantiers-techniques.md` |
| Lancer un test de charge (k6, dev) | `architecture/tests-de-charge.md` (scripts : `apps/api/load/`) |
| Réagir à une alerte (fiches pour l'humain) | `architecture/procedures-incident.md` |
| Savoir pourquoi un choix technique a été fait | `architecture/decisions/` (ADR) |
| Agent SRE : ce qu'il fait, runbooks en place, alertes couvertes | `architecture/aiops/guide.md` |
| Agent SRE (AIOps) : plan, phases, MVP | `architecture/aiops/README.md` |

## Produit (`produit/`, modifié par le propriétaire uniquement)
- `vision.md` : problème, public, proposition de valeur.
- `personas.md` : restaurateurs, techniciens, administration.
- `glossaire.md` : termes métier et leur nom dans le code.

## Fonctionnalités (`fonctionnalites/`)
- `carte.md` : les 31 fonctionnalités (F00 à F30), priorité, statut, dépendances.
- `regles-a-valider.md` : règles métier R01 à R20, tranchées ou ouvertes.
- `_modele.md` : modèle d'une fiche.
- Fiches rédigées :

| Fiche | Sujet |
|---|---|
| `F00-socle.md` | Socle du dépôt, CI, déploiement |
| `F01-socle-nestjs.md` | Socle de l'API NestJS |
| `F02-comptes-authentification.md` | Comptes, connexion, sessions, mot de passe |
| `F03-roles-permissions.md` | Rôles et permissions |
| `F04-organisations-etablissements.md` | Organisations, membres, invitations, établissements |
| `F05-journal-audit.md` | Journal d'audit |
| `F06-back-office.md` | Back-office, second facteur |
| `F07-catalogue.md` | Catalogue des équipements |
| `F08-bibliotheques-equipements.md` | Bibliothèques et équipements |
| `F09-historique-technique.md` | Historique technique des équipements |
| `F10-techniciens.md` | Inscription et validation des techniciens |
| `F11-competences-zones-disponibilites.md` | Compétences, zones, disponibilités |
| `F12-notifications.md` | Notifications et e-mails |
| `F13-demandes-intervention.md` | Demandes d'intervention et frais de déplacement |
| `F14-diffusion-matching.md` | Diffusion aux techniciens, affectation, arrivée sur place |
| `F15-diagnostic-devis.md` | Diagnostic et devis |
| `F30-applications-mobiles.md` | Applications mobiles (iPhone) |

## Front web (`web/`)
- `README.md` : plan du site (toutes les pages, numérotées P, R, T, A), organisation du code.
- `direction-artistique.md` : règles de design (mobile d'abord, épuré, sans emoji, anti-« effet IA »).
- `espaces.md` : choix de l'espace, organisation active, contrôles d'accès, affichage des boutons, navigation.
- `pages-communes.md` : pages publiques et pages de tout utilisateur connecté.
- `pages-restaurateur.md` : demandes, équipements, établissements, organisation.
- `pages-technicien.md` : dossier, compétences, propositions, missions.
- `pages-admin.md` : administration de la plateforme.

## Architecture (`architecture/`)
- `vue-ensemble.md` : schéma d'ensemble, modules de l'API, worker, front, environnements.
- `api.md` : conventions des routes (nommage, erreurs, pagination, montants).
- `routes.md` : catalogue de toutes les routes, faites et prévues.
- `modele-donnees.md` : conventions de la base, tables actuelles et prévues.
- `securite.md` : rôles, permissions, isolation (RLS), contextes système, audit, RGPD.
- `chantiers-techniques.md` : chantiers d'infrastructure (base PostgreSQL robuste, interrupteur Telegram).

### Décisions (`architecture/decisions/`)
| ADR | Sujet |
|---|---|
| 0001 | Architecture générale |
| 0002 | Migrations Prisma |
| 0003 | Stack de la marketplace |
| 0004 | Authentification et sessions (BFF, cookies) |
| 0005 | Réseau privé et Cloud SQL |
| 0006 | Accès à la base au moindre privilège |
| 0007 | Row-Level Security |
| 0008 | Stockage des fichiers (Cloud Storage) |
| 0009 | Géocodage (Google Maps) |
| 0010 | Notifications (SendGrid, Redis) |
| 0011 | Contexte système « dispatch » |
| 0012 | Contexte système « quotes » |
| 0013 | Interface hors ligne optimiste |
| 0014 | Contexte système « interventions » |
| 0015 | Fond de carte OpenFreeMap |
| 0016 | Observabilité (Cloud Monitoring) |
| 0017 | Adresses (API Adresse de l'État) |
| 0018 | Agent SRE : architecture (accepté, TypeScript) |
| 0019 | Agent SRE : modèle sur Vertex AI, Gemini jusqu'au lancement puis Claude (accepté) |
| 0020 | Agent SRE : identités et garde-fous (accepté) |
| 0021 | Agent SRE : moteur de règles et runbooks (accepté) |
| 0022 | Agent SRE : autonomie progressive (accepté) |
| 0023 | Staging temporaire, à la demande (principe accepté, mise en œuvre proposée) |
| 0024 | Durabilité des files Redis et BullMQ (accepté) |
| 0029 | Application iPhone native (proposée) |

## Hors de `docs/`
- `CLAUDE.md` (racine) : règles pour les agents.
- `apps/api/AGENTS.md`, `apps/web/AGENTS.md` : particularités de NestJS 12, Prisma 7 et Next.js 16.
- `.claude/skills/kitchn-design/SKILL.md` : règles d'interface (palette, états d'écran, accessibilité).
- `ops/telegram-bridge/README.md` : bot Telegram (issues, interrupteur de l'environnement dev).
