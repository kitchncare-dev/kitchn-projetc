-- This is an empty migration.
-- Messagerie (F22) toujours ouverte après la clôture : le restaurateur peut poser ses questions au technicien
-- (décision du propriétaire, 2026-12-10). Écriture permise sur une affectation active ou clôturée ; un désistement
-- (ENDED) la laisse en lecture seule.
DROP POLICY service_request_messages_insert ON "service_request_messages";
CREATE POLICY service_request_messages_insert ON "service_request_messages" FOR INSERT
  WITH CHECK ("author_user_id" = app.current_user_id()
          AND "assignment_id" IN (SELECT "id" FROM "assignments" WHERE "status" IN ('ACTIVE', 'COMPLETED'))
          AND (("author_side" = 'CUSTOMER' AND "organization_id" IN (SELECT app.user_organization_ids()))
            OR ("author_side" = 'TECHNICIAN' AND "technician_organization_id" IN (SELECT app.user_organization_ids()))));

-- Après la clôture, la demande n'est plus lisible par le technicien (RLS) : cette fonction ne rend que le
-- créateur de la demande (destinataire des notifications de message), pour une affectation clôturée de
-- l'organisation du technicien connecté.
CREATE FUNCTION app.completed_assignment_request_creator(p_assignment_id uuid) RETURNS uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT sr.created_by
    FROM app.assignments a
    JOIN app.service_requests sr ON sr.id = a.service_request_id
    WHERE a.id = p_assignment_id
      AND a.status = 'COMPLETED'
      AND a.technician_organization_id IN (SELECT app.user_organization_ids())
  $$;
REVOKE ALL ON FUNCTION app.completed_assignment_request_creator(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.completed_assignment_request_creator(uuid) TO app_runtime;
