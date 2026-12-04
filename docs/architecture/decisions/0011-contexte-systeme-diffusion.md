# 0011 : Contexte système « dispatch » pour la diffusion des demandes

- **Date** : 2026-12-04
- **Statut** : proposée (F14) ; à relire par le propriétaire avec la migration `f14_dispatch`
- **Précise** : `0007-row-level-security.md` (isolation en base), `0010-notifications-sendgrid-redis.md` (worker et files)

## Contexte
F14 diffuse une demande d'intervention d'une organisation **cliente** à des techniciens d'autres organisations, puis affecte la demande au premier technicien qui accepte. Ce traitement doit :
- lire la demande (copies figées de l'équipement et de l'établissement) **sans être membre** de l'organisation cliente : il tourne dans le worker (aucun utilisateur) ou pour un technicien (membre de sa seule organisation) ;
- écrire dans des tables partagées entre les deux organisations (vagues, propositions, affectations) et faire changer le statut de la demande (`ASSIGNED`, `NO_TECHNICIAN`).

Avec les politiques de l'ADR 0007, toutes ces lectures et écritures sont refusées. Les solutions écartées :
- **se faire passer pour le créateur de la demande** : le technicien agirait sous l'identité du client, l'audit et l'historique seraient faux ;
- **fonctions `SECURITY DEFINER` pour chaque opération** : logique métier déplacée dans le SQL, difficile à tester et à faire évoluer ;
- **rôle de base sans RLS** pour le worker : contournerait l'isolation sur toutes les tables.

## Décision
- Un **contexte système nommé** s'ajoute au contexte de requête : `RequestContext.system = 'dispatch'`, posé uniquement par `asDispatchSystem(fn)` (`src/core/database/request-context.ts`), jamais à partir d'une donnée de la requête HTTP.
- `RlsPool` le transmet à PostgreSQL avec l'utilisateur : `set_config('app.system', …)` à côté de `app.user_id`, sur chaque connexion empruntée. Hors de ce contexte, la valeur est une chaîne vide.
- Fonction SQL `app.current_system()` (exécutable par `app_runtime`).
- Politiques supplémentaires, **limitées aux tables de la diffusion** :

| Table | Politique `*_dispatch` | Autres politiques |
|---|---|---|
| `service_requests`, `service_request_status_history` | `FOR ALL` | membres de l'organisation cliente (ADR 0007) |
| `technician_profiles` | `FOR SELECT` | membres, administration (F10) |
| `dispatch_rounds` | `FOR ALL` | lecture : membres de l'organisation cliente |
| `technician_offers` | `FOR ALL` | lecture : organisation du **technicien** seulement (jamais le client) |
| `assignments` | `FOR ALL` | lecture : organisation cliente et organisation du technicien |

- Seul le module `dispatch` appelle `asDispatchSystem`. Les écritures sur `service_requests` restent faites par le module `requests` (transitions `markAssigned`, `markNoTechnician`, `proposePriceIncrease`), appelées par `dispatch` dans sa transaction.
- Le technicien lit ses propositions **sous sa propre identité** (RLS `technician_offers_technician`) ; la demande correspondante est lue dans le contexte `dispatch` et filtrée par l'API (ville et code postal avant acceptation, adresse et contact après).
- Le worker lance un passage chaque minute (file `dispatch`, tâche `dispatch-sweep`, BullMQ) ; l'API lance aussi la diffusion à l'envoi et après une relance acceptée. Le traitement est idempotent : chaque étape verrouille la demande (`SELECT … FOR UPDATE`).

## Conséquences
- Un nouveau traitement système (F17 paiements, F24 litiges…) demandera **une nouvelle valeur** de contexte et ses propres politiques, par ADR, et non la réutilisation de `dispatch`.
- Une erreur de code qui appellerait `asDispatchSystem` hors du module `dispatch` donnerait accès à toutes les demandes : relecture obligatoire de tout usage (recherche `asDispatchSystem`).
- Les tests e2e (rôle soumis à la RLS) vérifient que l'organisation cliente ne voit pas les propositions et qu'un autre technicien ne voit pas celles d'un confrère.
