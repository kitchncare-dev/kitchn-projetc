# Sécurité applicative

Règles à appliquer dans tout le code de l'API et du front. Les sessions sont décrites dans `decisions/0004-authentification-sessions.md`.

## Autorisation : rôles, permissions, périmètre

Deux contrôles, **tous les deux obligatoires** sur chaque route métier :
1. **Permission** : l'utilisateur a-t-il, via un rôle, la permission demandée (`quote.approve`…) ?
2. **Périmètre** : la ressource appartient-elle à une organisation, un établissement ou une bibliothèque auxquels il a accès ?

Une ressource hors périmètre renvoie **404** (et non 403), pour ne pas révéler son existence.

### Rôles

| Rôle | Portée | Attribué via |
|---|---|---|
| `SUPER_ADMIN`, `ADMIN_TECHNICIANS`, `ADMIN_CUSTOMERS`, `ADMIN_OPERATIONS`, `ADMIN_FINANCE`, `SUPPORT`, `MODERATOR` | plateforme | `user_roles` |
| `CUSTOMER_OWNER`, `CUSTOMER_MANAGER`, `CUSTOMER_EMPLOYEE` | organisation cliente (restaurateur) | `organization_memberships.role` |
| `TECHNICIAN_OWNER`, `TECHNICIAN_MEMBER` | organisation technicienne | `organization_memberships.role` |

### Permissions
- Nommées `<ressource>.<action>` en anglais : `request.read`, `request.update_status`, `quote.approve`, `payment.refund`, `technician.verify`, `library.share`, `equipment.update`.
- Déclarées dans le code (une constante par permission) et en base (`permissions`, `role_permissions`) par migration de données.
- Chaque route déclare sa permission par une dépendance FastAPI ; une route sans contrôle est un défaut bloquant en relecture (sauf routes publiques listées dans `api.md`).
- Masquer un bouton côté front n'est **jamais** une protection.

### Isolation des organisations
- Toute table métier porte directement ou indirectement un `organization_id`.
- Les requêtes de lecture passent par des fonctions de service qui prennent le **contexte de l'utilisateur** et appliquent le filtre de périmètre ; jamais de `select` sur une table métier sans ce filtre.
- **Chaque module a un test de fuite** : un utilisateur de l'organisation A ne peut ni lire, ni modifier, ni lister une ressource de l'organisation B.
- PostgreSQL Row-Level Security : défense en profondeur envisageable plus tard (ADR dédié), pas au MVP.

## Mesures obligatoires
| Sujet | Règle |
|---|---|
| Transport | HTTPS partout (Cloud Run) ; HSTS en production |
| Mots de passe | Argon2id ; longueur minimale 12 caractères ; jamais dans un log |
| Validation | Un schéma Pydantic d'entrée par opération (liste blanche, `extra="forbid"`) ; longueurs maximales sur tous les textes |
| SQL | SQLAlchemy ou requêtes paramétrées ; aucune concaténation de SQL |
| Abus | Limitation de débit sur les routes d'authentification et de récupération |
| Fichiers | Type réel vérifié, taille maximale, nom aléatoire, stockage privé, URL signée courte |
| Secrets | Secret Manager → variables d'environnement ; jamais dans Git, le front ou un log |
| Paiement | Aucun numéro de carte stocké ; webhooks à signature vérifiée et traitement idempotent |
| Concurrence | Affectations et acceptations dans une transaction avec verrou (`SELECT … FOR UPDATE`) ou contrainte d'unicité ; test de double acceptation |
| Idempotence | Les `POST` sensibles (paiement, affectation) acceptent un en-tête `Idempotency-Key` |
| CORS | Aucune origine navigateur autorisée tant que seul le BFF appelle l'API |

## Journal d'audit
Table `audit_logs` (F05). Sont **obligatoirement** audités :
- connexions administrateur, échecs répétés de connexion ;
- changements de rôles et de permissions, partages de bibliothèque ;
- suspension / réactivation de compte, validation / refus de technicien ;
- toute modification administrative de statut (motif obligatoire) ;
- acceptation de devis, affectation, remboursement, décision de litige.

Le journal d'audit n'est pas l'historique métier visible par le client (ex. `equipment_events`). Aucun secret, mot de passe ni jeton n'y est écrit.

## Données personnelles (RGPD)
- Collecter le minimum ; durée de conservation définie pour chaque donnée personnelle (sessions, IP, messages).
- Les conditions d'utilisation et politiques de confidentialité acceptées sont versionnées et leur acceptation conservée (F02).
