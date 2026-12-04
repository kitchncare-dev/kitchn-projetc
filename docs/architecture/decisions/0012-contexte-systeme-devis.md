# 0012 : Contexte système « quotes » pour les délais des devis

- **Date** : 2026-12-04
- **Statut** : proposée (F15) ; à relire par le propriétaire avec la migration `f15_quotes`
- **Précise** : `0007-row-level-security.md` (isolation en base), `0011-contexte-systeme-diffusion.md` (premier contexte système, règle « une valeur par traitement »)

## Contexte
F15 fait évoluer un devis selon des **délais** (R05) : sans choix du restaurateur dans les 15 minutes, le devis passe « à planifier » ; sans créneau choisi ni refus dans les 48 h, il expire. Ces passages :
- sont faits **par le worker** (aucun utilisateur connecté), chaque minute, pour que les deux parties soient prévenues à temps ;
- écrivent dans `quotes` et `quote_status_history`, tables partagées entre l'organisation cliente et l'organisation du technicien, toutes deux protégées par la RLS (ADR 0007).

Sans contexte particulier, le worker ne voit aucun devis. L'ADR 0011 interdit de réutiliser `dispatch` pour un autre traitement.

Le passage du délai est aussi appliqué **à la lecture** et **avant chaque décision**, sous l'identité de l'utilisateur (client ou technicien, qui ont les droits de mise à jour) : l'état rendu ne dépend donc pas de la fréquence du worker. Le contexte système ne sert qu'au passage périodique.

## Décision
- Nouvelle valeur de contexte : `RequestContext.system = 'quotes'`, posée uniquement par `asQuotesSystem(fn)` (`src/core/database/request-context.ts`), transmise par `RlsPool` (`app.system`) comme `dispatch`.
- Politiques supplémentaires, **limitées à deux tables** :

| Table | Politique `*_system` | Autres politiques |
|---|---|---|
| `quotes` | `FOR ALL`, `app.current_system() = 'quotes'` | lecture et mise à jour : organisation cliente et organisation du technicien ; création : organisation du technicien d'une affectation active |
| `quote_status_history` | `FOR ALL`, idem | lecture : les deux organisations ; ajout : les deux organisations |

- Les versions, lignes, créneaux et rapports de diagnostic ne sont **pas** accessibles dans ce contexte : le passage périodique n'en a pas besoin. Les destinataires des notifications (créateur de la demande, technicien) sont lus par jointure sur `users`, sans RLS.
- Seul le module `quotes` appelle `asQuotesSystem`, dans `QuotesService.sweep()` (file `quotes`, tâche `quotes-sweep`, BullMQ, chaque minute). Chaque devis est verrouillé (`SELECT … FOR UPDATE`) puis traité par les mêmes règles que la lecture (`deadlineSteps`, `quote-rules.ts`) : le traitement est idempotent.

## Conséquences
- Un usage de `asQuotesSystem` hors du module `quotes` donnerait accès à tous les devis : relecture obligatoire de tout usage (recherche `asQuotesSystem`).
- F17 (paiements) lira `quotes.travel_fee_included` et `decided_at` sous sa propre identité ou son propre contexte (nouvel ADR), pas sous `quotes`.
- Les tests e2e (`on-site.e2e-spec.ts`, rôle soumis à la RLS) vérifient le passage à « à planifier » puis à « expiré » par `sweep`, et qu'une autre organisation ne voit aucun devis.
