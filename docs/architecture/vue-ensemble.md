# Vue d'ensemble de l'architecture

Résumé des choix : `decisions/0001-architecture-generale.md` (infrastructure), `decisions/0002-migrations-prisma.md` (migrations), `decisions/0003-stack-marketplace.md` (stack), `decisions/0004-authentification-sessions.md` (sessions), `decisions/0005-reseau-prive-cloud-sql.md` (réseau), `decisions/0006-acces-base-moindre-privilege.md` (droits sur la base), `decisions/0007-row-level-security.md` (isolation en base), `decisions/0008-stockage-fichiers-cloud-storage.md` (fichiers), `decisions/0009-geocodage-google-maps.md` (géocodage), `decisions/0010-notifications-sendgrid-redis.md` (notifications, e-mails, files, worker), `decisions/0011-contexte-systeme-diffusion.md` (contexte système de la diffusion), `decisions/0013-interface-hors-ligne-optimiste.md` (front : interface optimiste, cache client, hors ligne), `decisions/0015-fond-de-carte-openfreemap.md` (fond de carte de la mini-carte du technicien).

## Schéma

```
           Navigateur (restaurateur, technicien, admin)
                    │  cookies HttpOnly
                    ▼
     my-web-app : Next.js 16 (BFF, rendu serveur)        App mobile (P3)
                    │  API_URL + Bearer                         │ Bearer
                    ▼                                           ▼
     my-api : NestJS, monolithe modulaire  ◀────────────────────┘
       │ dépose e-mails et tâches (BullMQ)      ├──▶ Cloud Storage (bucket privé, URL signées)
       │                                        └──▶ Google Maps Geocoding
       │  Direct VPC egress (app-vpc)
       ▼
  ┌──────────────── réseau privé (app-vpc) ────────────────┐
  │ Cloud SQL PostgreSQL 16 + PostGIS (IP privée, RLS)      │
  │ Memorystore Redis (AUTH + TLS) : files « mail »,        │
  │   « maintenance », « dispatch », « quotes »             │
  └─────────────────────────────────────────────────────────┘
       ▲                         ▲
       │                         │ consomme les files, tâches planifiées (matin ; vagues chaque minute)
       │              my-api-worker (même image, sans route métier, trafic interne)
       │                         └──▶ SendGrid (désactivé tant que le domaine manque)
  my-api-migrate (Cloud Run Job, prisma migrate deploy, utilisateur propriétaire) lancé par deploy.yml

  telegram-bridge (dev) : bot Telegram → issues GitHub et agents ; interrupteur /shutdown, /start_all, /etat
```

Services Cloud Run : `my-api`, `my-web-app`, `my-api-worker`, Job `my-api-migrate`, et en dev seulement `telegram-bridge` (`ops/telegram-bridge`). Infrastructure décrite par Terraform (`infra/`), appliquée à la main par un humain ; images déployées par `deploy.yml` (API, worker, front) et `deploy-bridge.yml` (bridge).

## Principes
1. **L'API détient toutes les règles métier** : autorisations, tarification, attribution, transitions de statut. Le front affiche et relaie.
2. **PostgreSQL est la source de vérité.** Une notification, une tâche BullMQ ou un événement temps réel n'est jamais la preuve d'une opération.
3. **Isolation des organisations** : filtre de périmètre dans les services + Row-Level Security en base (voir `securite.md`).
4. **Opérations critiques** (affectation, devis accepté, paiement) : dans une transaction (`prisma.$transaction`), idempotentes, auditées.
5. **Statuts** : chaque objet à cycle de vie a sa machine à états **dans l'API** ; une transition interdite renvoie 409. On distingue le statut de la demande, du devis, de l'intervention et du paiement.
6. **Historique jamais réécrit** : un devis accepté est figé ; une modification crée une nouvelle version.

## Organisation de l'API (`apps/api`, NestJS)

```
apps/api/
├── prisma/
│   ├── schema.prisma        # modèle de données (source pour le client Prisma)
│   └── migrations/          # migrations SQL versionnées (relues à la main)
├── src/
│   ├── main.ts              # démarrage de l'API (port PORT)
│   ├── app.setup.ts         # ValidationPipe global, filtre d'erreurs, Swagger (hors production)
│   ├── app.module.ts        # importe les modules
│   ├── worker.ts            # démarrage du worker (my-api-worker) : contexte Nest sans HTTP + /health
│   ├── worker/              # WorkerModule : processeurs des files « mail », « maintenance », « dispatch » et « quotes »
│   ├── health/              # /health, /version (F00), /dbup (F01)
│   ├── generated/prisma/    # client Prisma généré (jamais commité)
│   ├── core/                # transversal, sans logique métier
│   │   ├── database/        # PrismaService, connexion IAM Cloud SQL, RlsPool + contexte de requête (RLS)
│   │   ├── errors/          # filtre d'exceptions, format d'erreur unique
│   │   ├── auth/            # décorateurs @Public, @AuthenticatedOnly, @CurrentAuth (la garde JWT est dans modules/auth)
│   │   ├── queue/           # connexion Redis (Memorystore) pour BullMQ
│   │   ├── dates/
│   │   └── pagination/
│   └── modules/
│       └── <module>/
│           ├── <module>.module.ts
│           ├── <module>.controller.ts   # routes, minces : DTO → service → DTO
│           ├── <module>.service.ts      # règles métier, transactions
│           ├── dto/                     # DTO d'entrée et de sortie
│           └── <module>.service.spec.ts # tests unitaires
├── scripts/                 # migrate.mjs (Job de migration), grant-role.mjs, check-forbidden.mjs (lint)
└── test/
    └── <module>.e2e-spec.ts # tests HTTP (Supertest) sur une base PostgreSQL de test, avec le rôle soumis à la RLS
```

Règles de dépendance :
- `controller` → `service` → Prisma. Un contrôleur n'accède jamais à Prisma.
- Un module n'écrit **jamais** dans les tables d'un autre module : il importe ce module et appelle son service exporté.
- `core/` ne dépend d'aucun module métier.
- Pas de dépendance circulaire entre modules (`forwardRef` interdit sauf justification dans la PR).
- Les événements internes (ex. « devis accepté ») passeront par `@nestjs/event-emitter`, puis par une table `outbox_events` publiée vers BullMQ (BullMQ existe depuis F12 ; la table `outbox_events` reste à créer quand un événement devra être garanti avec sa transaction).
- Un fournisseur externe est toujours derrière une classe abstraite, avec une implémentation en mémoire pour le local, les tests et la CI (`Mailer`, `Geocoder`, stockage des fichiers), choisie selon les variables d'environnement.

### Modules (faits et prévus)

Faits (`apps/api/src/modules/`) :

| Module | Rôle | Fonctionnalités |
|---|---|---|
| `legal` | documents légaux et acceptations | F02 |
| `appearance` | apparence du site : palette commune à tous les visiteurs, versionnée et auditée (lecture publique, modification `admin:appearance.manage`) | F06 |
| `users` | comptes, profil | F02 |
| `auth` | inscription, sessions, garde globale, MFA, réinitialisation du mot de passe, vérification de l'adresse | F02, F06, F12 |
| `permissions` | rôles, permissions, administration des rôles | F03 |
| `organizations` | membres, invitations, établissements, contrôle d'accès par organisation | F04 |
| `audit` | journal d'audit | F05 |
| `admin` | back-office (utilisateurs, organisations, suspension) | F06 |
| `catalog` | catégories et types d'équipement, marques | F07 |
| `equipment` | bibliothèques, équipements, documents, historique | F08, F09 |
| `files` | stockage Cloud Storage (ADR 0008) | F08, F10 |
| `technicians` | dossier, validation, justificatifs, compétences, zones, disponibilités, recherche des candidats | F10, F11 |
| `geocoding` | Google Maps Geocoding (ADR 0009) | F11, F14 |
| `mail` | e-mails (SendGrid, file `mail` ; ADR 0010) | F02, F12 |
| `notifications` | centre de notifications, alertes planifiées des justificatifs | F12 |
| `requests` | demandes d'intervention : brouillon, pièces jointes, envoi (copies figées), annulation, historique des statuts | F13 |

| `pricing` | barème versionné des frais de déplacement, calcul des frais | F13 |
| `dispatch` | diffusion par vagues (zones A, B, C), propositions aux techniciens, affectation au premier qui accepte, relance plus chère, paramètres de diffusion ; affectations du technicien : départ, positions, arrivée sur place (R05) ; contexte système `dispatch` (ADR 0011) | F14 |
| `quotes` | rapport de diagnostic, devis versionné (lignes, TVA, créneaux), choix du restaurateur, délais (« à planifier », expiration, puis clôture de la demande, R22), paramètres ; contexte système `quotes` (ADR 0012) | F15 |

`interventions` (F16 : démarrage, compte rendu, photos, clôture ; contexte système `interventions`, ADR 0014), `events` (flux temps réel SSE et annonce des écritures, avec `core/events`, ADR 0027), `tracking` (R03 : état court d'une demande, relu par l'écran de suivi, ADR 0027), `messages` (F22 : conversation d'une demande affectée, texte et photos, lecture seule après la clôture), `schedule` (F18, F21 : rendez-vous à venir, lecture seule sous RLS depuis les instantanés de la demande, devis et affectations ; aucune écriture). Prévus : `payments` (F17), `reviews` (F23), `disputes` (F24).

**Worker** (`src/worker.ts`, `src/worker/worker.module.ts`, service Cloud Run `my-api-worker`, ADR 0010) : même image que l'API, contexte Nest **sans route HTTP métier** (un serveur minimal ne répond qu'à `/health`), trafic interne uniquement ; traite les files Redis (BullMQ) `mail` (envoi SendGrid), `maintenance` (tâches planifiées : alertes des justificatifs à 7 h, heure de Paris) `dispatch` (avancement des vagues de diffusion chaque minute, F14 ; l'API lance aussi la diffusion à l'envoi d'une demande) et `quotes` (délais des devis chaque minute, F15 ; aussi appliqués à la lecture). Sans `REDIS_HOST` (local, tests, CI), l'API envoie sur place, en mémoire. **Envoi réel des e-mails désactivé** tant que le domaine d'expédition n'existe pas (pas de clé SendGrid : e-mails abandonnés et journalisés) ; il sera activé par la branche `claude/f12-sendgrid-domaine`.

Un module n'est créé qu'avec la fonctionnalité qui en a besoin.

## Organisation du front (`apps/web`)
État (2026-12-26) : écrans des trois espaces en service, détail par page dans `../web/README.md` et `../web/pages-*.md`. Organisation :
- App Router : `app/(public)`, `app/(commun)`, `app/(restaurateur)` (adresses sans préfixe), `app/technicien`, `app/admin` ; `app/bff` pour les appels venant du navigateur.
- **Plan du site, pages et boutons, choix de l'espace (restaurateur, technicien, administration)** : `../web/README.md` et `../web/espaces.md`.
- Appels à l'API **uniquement côté serveur** (Server Components, Server Actions, Route Handlers) via un client unique dans `lib/api/`, typé à partir du schéma OpenAPI de l'API.
- Le front ne déduit jamais un droit : il affiche ce que l'API autorise (`allowed_actions`, voir `api.md`).
- Interface : `../web/direction-artistique.md` et skill `kitchn-design`.

## Environnements

| Environnement | Rôle | Base |
|---|---|---|
| local | développement ; PostgreSQL 16 + PostGIS en conteneur ; sans Redis ni clés : e-mails, fichiers et géocodage en mémoire | locale |
| CI | tests ; PostgreSQL 16 + PostGIS jetable (`postgis/postgis:16-3.5`), toutes les migrations appliquées, API connectée avec un rôle soumis à la RLS | jetable |
| dev (projet `kitchn-dev-515310`) | intégration et recette (= « staging » de la spécification) | `monapp-dev-db` |
| prod (projet `kitchn-prod-515310`) | production, déploiement après approbation humaine | `monapp-prod-db` |

Secrets, bases et comptes de paiement sont séparés par environnement.

L'environnement **dev** s'éteint et se rallume depuis le bot Telegram (`/shutdown`, `/start_all`, `/etat`) : accès public de `my-api` et `my-web-app` fermé, worker à 0 instance, base arrêtée ; Redis reste allumé (privé, il ne peut pas être arrêté). Un déploiement est refusé tant que l'environnement est éteint. Détails : `ops/telegram-bridge/README.md`.
