-- Migration sans changement de schéma : fonction de purge seulement.
-- ---------------------------------------------------------------------------
-- Conservation des positions du technicien (R05 g, décision du propriétaire du 2026-12-10) : donnée personnelle,
-- gardée 48 h après la fin de l'intervention (délai d'ouverture d'un litige, R16), puis effacée. La fin est
-- `assignments.ended_at`, renseignée pour toute affectation qui n'est plus ACTIVE (clôture ou désistement,
-- contrainte assignments_ended_iff_ended_at) : une affectation en cours garde toujours ses positions.
-- app_runtime n'a pas DELETE sur assignment_positions : l'effacement passe par cette fonction, lancée chaque heure
-- par le worker (file « dispatch »). À prévoir avec F24 : un litige ouvert devra suspendre l'effacement.
-- ---------------------------------------------------------------------------
CREATE FUNCTION app.purge_assignment_positions() RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    WITH purged AS (
      DELETE FROM app.assignment_positions p
      USING app.assignments a
      WHERE a.id = p.assignment_id
        AND a.status <> 'ACTIVE'
        AND a.ended_at IS NOT NULL
        AND a.ended_at < now() - interval '48 hours'
      RETURNING 1
    )
    SELECT count(*)::integer FROM purged
  $$;
REVOKE ALL ON FUNCTION app.purge_assignment_positions() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.purge_assignment_positions() TO app_runtime;

-- ---------------------------------------------------------------------------
-- Type de lieu sur une mission terminée (F04, 2026-12-10) : le résumé lu par le technicien ajoute `kind` (déjà
-- dans establishment_snapshot). Même signature : droits inchangés (EXECUTE par app_runtime seulement).
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION app.technician_completed_requests()
  RETURNS TABLE (
    service_request_id uuid,
    description text,
    equipment_snapshot jsonb,
    place jsonb
  )
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT sr.id,
           sr.description::text,
           sr.equipment_snapshot,
           jsonb_build_object(
             'name', sr.establishment_snapshot->>'name',
             'kind', sr.establishment_snapshot->>'kind',
             'address_line1', sr.establishment_snapshot->>'address_line1',
             'address_line2', sr.establishment_snapshot->>'address_line2',
             'postal_code', sr.establishment_snapshot->>'postal_code',
             'city', sr.establishment_snapshot->>'city'
           )
    FROM app.service_requests sr
    WHERE sr.id IN (
      SELECT a.service_request_id FROM app.assignments a
      WHERE a.status = 'COMPLETED' AND a.technician_user_id = app.current_user_id()
    )
  $$;
