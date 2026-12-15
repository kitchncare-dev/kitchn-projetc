# 0014 : Contexte système « interventions » pour la clôture d'une demande

- **Date** : 2026-12-08
- **Statut** : proposée (F16) ; à relire par le propriétaire avec la migration `f16_interventions`
- **Précise** : `0007-row-level-security.md`, `0011-contexte-systeme-diffusion.md`, `0012-contexte-systeme-devis.md`

## Contexte
À la fin d'une intervention (ou à la clôture avec le seul rapport), le **technicien** doit faire passer la demande à `COMPLETED`, terminer son affectation et ajouter une entrée vérifiée à l'historique de l'équipement. Ces tables appartiennent à l'organisation cliente : la RLS ne donne au technicien que la lecture de la demande affectée, et aucun droit sur l'historique de l'équipement. Les modules restent propriétaires de leurs tables (`requests`, `dispatch`, `equipment`) : `interventions` appelle leurs méthodes exportées (`markCompleted`, `recordVerified`) dans sa transaction.

## Décision
- Nouvelle valeur : `RequestContext.system = 'interventions'`, posée uniquement par `asInterventionsSystem(fn)`, en gardant l'utilisateur (le technicien).
- Politiques `FOR ALL`, `app.current_system() = 'interventions'`, **limitées à cinq tables** : `service_requests`, `service_request_status_history`, `assignments`, `equipment_history_entries`, et `interventions` (relances du worker, R22 : toutes les 3 h tant que l'intervention n'est pas terminée ; `InterventionsService.remind`, file `interventions`).
- Seul `InterventionsService` l'utilise (`complete`, `closeWithReport`), après avoir vérifié sous l'identité du technicien : affectation active à son nom, arrivée validée, demande en cours, compte rendu complet ou devis compatible. Les mises à jour sont conditionnelles (`IN_PROGRESS` → `COMPLETED`, `ACTIVE` → `COMPLETED`) : une double clôture échoue.
- Le code de démarrage n'utilise pas de contexte système : la fonction `SECURITY DEFINER` `app.check_quote_start_code(quote_id, code)` le compare et compte les erreurs, sans jamais le renvoyer.
- Note du 2026-12-15 (R22) : `QuotesService.closeExpired` (passage périodique, sans utilisateur) l'utilise aussi, pour clore la demande d'un devis expiré dont l'affectation est encore active. Il lui faut lire le devis et le constat du diagnostic : deux politiques **en lecture seule** s'ajoutent (`quotes_interventions_read`, `diagnostic_reports_interventions_read`, migration `r22_expired_quote_closure`) ; le statut du devis reste écrit dans le contexte `quotes`.
  - Note du 2026-12-09 : remplacée par `app.check_assignment_start_code(assignment_id, code, next_code)` (code à 4 chiffres par affectation, usage unique, migration `start_codes`) ; même principe, toujours sans contexte système.

## Conséquences
- Tout usage de `asInterventionsSystem` hors de `InterventionsService` et de `QuotesService` (refus, clôture à l'expiration) ouvrirait ces cinq tables : relecture obligatoire (recherche `asInterventionsSystem`).
- Les tests e2e (`interventions.e2e-spec.ts`) vérifient la clôture et qu'une autre organisation ne lit ni intervention, ni photo, ni code.
