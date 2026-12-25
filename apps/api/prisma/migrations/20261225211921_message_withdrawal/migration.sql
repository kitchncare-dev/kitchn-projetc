-- AlterTable
ALTER TABLE "service_request_messages" ADD COLUMN     "withdrawn_at" TIMESTAMPTZ(6);

-- ===========================================================================
-- Ajouts manuels (non produits par Prisma) : retrait d'un message pas encore lu (F22, décision du 2026-12-25)
-- ===========================================================================

-- Une photo ou une vidéo n'est jamais retirée
ALTER TABLE "service_request_messages"
  ADD CONSTRAINT "service_request_messages_withdrawn_text_only" CHECK ("withdrawn_at" IS NULL OR "file_id" IS NULL);

-- Droits (ADR 0006) : cette colonne seule ; le contenu d'un message reste impossible à modifier ou à supprimer.
GRANT UPDATE ("withdrawn_at") ON "service_request_messages" TO app_runtime;

-- RLS (ADR 0007) : l'auteur seul, une seule fois, sans retour en arrière.
CREATE POLICY service_request_messages_withdraw ON "service_request_messages" FOR UPDATE
  USING ("author_user_id" = app.current_user_id() AND "withdrawn_at" IS NULL)
  WITH CHECK ("author_user_id" = app.current_user_id() AND "withdrawn_at" IS NOT NULL);

-- Chacun ne voit que sa propre lecture (message_reads) : cette fonction rend seulement la date de la dernière lecture
-- de l'autre côté, à un membre de l'organisation de l'auteur.
CREATE FUNCTION app.conversation_read_at(p_assignment_id uuid, p_author_side text) RETURNS timestamptz
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT max(r.last_read_at)
    FROM app.assignments a
    JOIN app.message_reads r ON r.service_request_id = a.service_request_id
    WHERE a.id = p_assignment_id
      AND r.user_id <> app.current_user_id()
      AND CASE p_author_side
            WHEN 'CUSTOMER' THEN r.organization_id = a.technician_organization_id
                             AND a.organization_id IN (SELECT app.user_organization_ids())
            WHEN 'TECHNICIAN' THEN r.organization_id = a.organization_id
                               AND a.technician_organization_id IN (SELECT app.user_organization_ids())
            ELSE false
          END
  $$;
REVOKE ALL ON FUNCTION app.conversation_read_at(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.conversation_read_at(uuid, text) TO app_runtime;
