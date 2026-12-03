# Vue d'ensemble de l'architecture

Résumé des choix : `decisions/0001-architecture-generale.md` (infrastructure), `decisions/0003-stack-marketplace.md` (stack), `decisions/0004-authentification-sessions.md` (sessions), `decisions/0005-reseau-prive-cloud-sql.md` (réseau), `decisions/0006-acces-base-moindre-privilege.md` (droits sur la base).

## Schéma

```
           Navigateur (restaurateur, technicien, admin)
                    │  cookies HttpOnly
                    ▼
     my-web-app : Next.js 16 (BFF, rendu serveur)        App mobile (P3)
                    │  API_URL + Bearer                         │ Bearer
                    ▼                                           ▼
     my-api : NestJS, monolithe modulaire  ◀────────────────────┘
          │  Direct VPC egress (app-vpc)
          ▼
  ┌─────────────── réseau privé ───────────────┐
  │ Cloud SQL PostgreSQL 16 + PostGIS (IP privée)│      Plus tard : Cloud Storage, fournisseurs
  │ Memorystore Redis (plus tard, BullMQ)        │      email/SMS, cartographie, paiement
  └──────────────────────────────────────────────┘
          ▲
  my-api-migrate (Cloud Run Job, prisma migrate deploy, utilisateur propriétaire) lancé par deploy.yml
```

## Principes
1. **L'API détient toutes les règles métier** : autorisations, tarification, attribution, transitions de statut. Le front affiche et relaie.
2. **PostgreSQL est la source de vérité.** Une notification, une tâche BullMQ ou un message Socket.IO n'est jamais la preuve d'une opération.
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
│   ├── main.ts              # démarrage, ValidationPipe global, filtre d'erreurs, Swagger
│   ├── app.module.ts        # importe les modules
│   ├── health/              # /health et /version (F00)
│   ├── core/                # transversal, sans logique métier
│   │   ├── config/          # variables d'environnement validées au démarrage
│   │   ├── prisma/          # PrismaService (connecteur Cloud SQL IAM, périmètre RLS)
│   │   ├── errors/          # filtre d'exceptions, format d'erreur unique
│   │   ├── auth/            # décorateurs @Public, @CurrentAuth (la garde JWT est dans modules/auth)
│   │   └── pagination/
│   └── modules/
│       └── <module>/
│           ├── <module>.module.ts
│           ├── <module>.controller.ts   # routes, minces : DTO → service → DTO
│           ├── <module>.service.ts      # règles métier, transactions
│           ├── dto/                     # DTO d'entrée et de sortie
│           └── <module>.service.spec.ts # tests unitaires
└── test/
    └── <module>.e2e-spec.ts # tests HTTP (Supertest) sur une base PostgreSQL de test, dont isolation
```

Règles de dépendance :
- `controller` → `service` → Prisma. Un contrôleur n'accède jamais à Prisma.
- Un module n'écrit **jamais** dans les tables d'un autre module : il importe ce module et appelle son service exporté.
- `core/` ne dépend d'aucun module métier.
- Pas de dépendance circulaire entre modules (`forwardRef` interdit sauf justification dans la PR).
- Les événements internes (ex. « devis accepté ») passent par `@nestjs/event-emitter`, puis par la table `outbox_events` quand BullMQ existera.

### Modules prévus

| Module | Fonctionnalités | Module | Fonctionnalités |
|---|---|---|---|
| `legal` (documents légaux et acceptations) | F02 | `requests` | F13 |
| `users` | F02 | `pricing` | F13 |
| `auth` (garde globale, réinitialisation du mot de passe) | F02 | `dispatch` | F14 |
| `organizations` (membres, invitations, établissements, contrôle d'accès par organisation) | F04 | `quotes` | F15 |
| `permissions` (rôles, permissions, administration des rôles) | F03 | `interventions` | F16 |
| `audit` | F05 | `payments` | F17 |
| `admin` | F06 | `notifications` (centre, alertes planifiées ; faite) | F12 |
| `catalog` | F07 | `scheduling` | F18, F21 |
| `equipment` (bibliothèques, équipements, documents, historique) | F08, F09 | `messaging` | F22 |
| `files` (stockage Cloud Storage, ADR 0008) | F08, F10 | `reviews` | F23 |
| `technicians` (profil, validation, zones) | F10, F11 | `disputes` | F24 |
| `geocoding` (Google Maps Geocoding, ADR 0009) | F11, F14 | `mail` (SendGrid, file `mail`, ADR 0010 ; faite) | F02, F12 |

**Worker** (`src/worker.ts`, `src/worker/worker.module.ts`, service Cloud Run `my-api-worker`, ADR 0010) : même image que l'API, sans route HTTP métier ; traite les files Redis (BullMQ) `mail` (envoi SendGrid) et `maintenance` (tâches planifiées, alertes des justificatifs à 7 h). Sans `REDIS_HOST` (local, tests, CI), l'API envoie sur place, en mémoire.

Un module n'est créé qu'avec la fonctionnalité qui en a besoin.

## Organisation du front (`apps/web`)
- App Router, avec un groupe de routes par espace : `(public)`, `(restaurateur)`, `(technicien)`, `(admin)`.
- Appels à l'API **uniquement côté serveur** (Server Components, Server Actions, Route Handlers) via un client unique dans `lib/api/`, typé à partir du schéma OpenAPI de l'API.
- Le front ne déduit jamais un droit : il affiche ce que l'API autorise (`allowed_actions`, voir `api.md`).
- Interface : skill `kitchn-design`.

## Environnements

| Environnement | Rôle | Base |
|---|---|---|
| local | développement ; PostgreSQL 16 + PostGIS en conteneur | locale |
| CI | tests ; PostgreSQL jetable, toutes les migrations appliquées | jetable |
| dev (projet `kitchn-dev-515310`) | intégration et recette (= « staging » de la spécification) | `monapp-dev-db` |
| prod (projet `kitchn-prod-515310`) | production, déploiement après approbation humaine | `monapp-prod-db` |

Secrets, bases et comptes de paiement sont séparés par environnement.
