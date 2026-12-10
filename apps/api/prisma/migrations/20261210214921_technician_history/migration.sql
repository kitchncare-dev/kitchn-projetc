-- This is an empty migration.

-- Historique du technicien (F16) : une fois la mission terminée, la demande ne lui est plus lisible (RLS limitée
-- aux affectations actives). Cette fonction n'en rend qu'un résumé, pour ses propres missions terminées :
-- équipement, établissement (nom et adresse, utiles au devis) et description ; ni contact, ni consignes d'accès,
-- ni pièces jointes.
CREATE FUNCTION app.technician_completed_requests()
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
REVOKE ALL ON FUNCTION app.technician_completed_requests() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.technician_completed_requests() TO app_runtime;
