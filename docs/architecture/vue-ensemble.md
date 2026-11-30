# Vue d'ensemble de l'architecture

Résumé des choix : `decisions/0001-architecture-generale.md` (infrastructure), `decisions/0003-stack-marketplace.md` (stack de la marketplace), `decisions/0004-authentification-sessions.md` (sessions).

## Schéma

```
           Navigateur (restaurateur, technicien, admin)
                    │  cookies HttpOnly
                    ▼
     my-web-app : Next.js 16 (BFF, rendu serveur)        App mobile (P3)
                    │  API_URL + Bearer                         │ Bearer
                    ▼                                           ▼
     my-api : FastAPI, monolithe modulaire  ◀───────────────────┘
          │                    │
          ▼                    ▼
  Cloud SQL PostgreSQL 16   (plus tard) Cloud Storage, Cloud Tasks,
  + PostGIS                 fournisseurs email/SMS, cartographie, paiement
          ▲
  my-api-migrate (Cloud Run Job, Alembic) lancé par deploy.yml
```

## Principes
1. **L'API détient toutes les règles métier** : autorisations, tarification, attribution, transitions de statut. Le front affiche et relaie.
2. **PostgreSQL est la source de vérité.** Une notification, une tâche ou un message temps réel n'est jamais la preuve d'une opération.
3. **Isolation des organisations** : toute lecture ou écriture de données métier est filtrée par le périmètre de l'utilisateur (voir `securite.md`).
4. **Opérations critiques** (affectation, devis accepté, paiement) : dans une transaction, idempotentes, auditées.
5. **Statuts** : chaque objet à cycle de vie a sa machine à états **dans l'API** ; une transition interdite renvoie 409. On distingue le statut de la demande, du devis, de l'intervention et du paiement (pas de statut global unique).
6. **Historique jamais réécrit** : un devis accepté est figé ; une modification crée une nouvelle version.

## Organisation de l'API (`apps/api`)

```
apps/api/
├── app/
│   ├── main.py              # création de l'app, routes de santé, inclusion des routeurs
│   ├── core/                # transversal, sans logique métier
│   │   ├── config.py        # paramètres lus dans l'environnement
│   │   ├── db.py            # moteur SQLAlchemy, session par requête
│   │   ├── errors.py        # format d'erreur unique
│   │   ├── security.py      # hachage, jetons, utilisateur courant
│   │   └── pagination.py
│   └── modules/
│       └── <module>/        # un dossier par domaine (liste ci-dessous)
│           ├── models.py    # tables SQLAlchemy du module
│           ├── schemas.py   # modèles Pydantic d'entrée et de sortie
│           ├── service.py   # règles métier, transactions
│           ├── router.py    # routes HTTP, minces : validation → service → réponse
│           └── permissions.py (si besoin)
├── migrations/versions/     # migrations Alembic, numérotées 0001, 0002…
└── tests/
    └── <module>/            # tests du module, dont isolation et permissions
```

Règles de dépendance :
- `router` → `service` → `models`. Un routeur n'exécute pas de requête SQL lui-même.
- Un module n'écrit **jamais** dans les tables d'un autre module : il appelle une fonction du `service` de ce module.
- `core/` ne dépend d'aucun module.
- Les modèles SQLAlchemy de tous les modules sont importés dans `migrations/env.py` (`target_metadata`) ; `alembic revision --autogenerate` peut servir de brouillon, mais **chaque migration est relue et corrigée à la main**.

### Modules prévus

| Module | Fonctionnalités | Module | Fonctionnalités |
|---|---|---|---|
| `auth` | F02 | `requests` | F13 |
| `users` | F02 | `pricing` | F13 |
| `access` (rôles, permissions) | F03 | `dispatch` | F14 |
| `organizations` (+ membres) | F04 | `quotes` | F15 |
| `establishments` | F04 | `interventions` | F16 |
| `audit` | F05 | `payments` | F17 |
| `admin` | F06 | `notifications` | F12 |
| `catalog` | F07 | `scheduling` | F18, F21 |
| `equipment` (bibliothèques, unités) | F08, F09 | `messaging` | F22 |
| `files` | F09, F10 | `reviews` | F23 |
| `technicians` (profil, validation, zones) | F10, F11 | `disputes` | F24 |

Un module n'est créé qu'avec la fonctionnalité qui en a besoin.

## Organisation du front (`apps/web`)
- App Router, avec un groupe de routes par espace : `(public)`, `(restaurateur)`, `(technicien)`, `(admin)`.
- Appels à l'API **uniquement côté serveur** (Server Components, Server Actions, Route Handlers) via un client unique dans `lib/api/`.
- Le front ne déduit jamais un droit : il affiche ce que l'API autorise (champ `allowed_actions` renvoyé par l'API quand c'est utile, voir `api.md`).
- Interface : skill `kitchn-design`.

## Environnements

| Environnement | Rôle | Base |
|---|---|---|
| local | développement et tests (`pytest` sur SQLite pour les migrations, PostgreSQL local conseillé pour le reste) | locale |
| dev (projet `kitchn-dev-515310`) | intégration et recette (= « staging » de la spécification) | `monapp-dev-db` |
| prod (projet `kitchn-prod-515310`) | production, déploiement après approbation humaine | `monapp-prod-db` |

Secrets, bases et comptes de paiement sont séparés par environnement.
