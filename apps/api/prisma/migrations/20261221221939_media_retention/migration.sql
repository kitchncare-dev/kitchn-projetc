-- AlterTable
ALTER TABLE "files" ADD COLUMN     "purged_at" TIMESTAMPTZ(6);

-- ---------------------------------------------------------------------------
-- Rétention des médias d'intervention (ADR 0025, décision du propriétaire du 2026-12-21) : pièces jointes de la
-- demande, photos des messages et photos du compte rendu sont effacées du stockage 7 jours après la clôture
-- (COMPLETED) ou l'annulation (CANCELLED) de la demande, ou 7 jours après leur envoi s'il est plus tardif. La
-- fiche reste (trace des litiges) et reçoit purged_at.
-- app_runtime n'a pas de droit de lecture hors de ses organisations (RLS) : la sélection et le marquage passent
-- par deux fonctions SECURITY DEFINER, sur le modèle de app.purge_deleted_notifications().
-- ---------------------------------------------------------------------------

-- Fichiers arrivés à échéance (fonction interne, non exécutable par app_runtime)
CREATE FUNCTION app.media_retention_candidates() RETURNS TABLE (file_id uuid, storage_key text, created_at timestamptz)
  LANGUAGE sql STABLE SET search_path = app, pg_temp
  AS $$
    WITH media AS (
      SELECT a.file_id, a.service_request_id FROM app.service_request_attachments a
      UNION ALL
      SELECT p.file_id, i.service_request_id
        FROM app.intervention_photos p
        JOIN app.interventions i ON i.id = p.intervention_id
      UNION ALL
      SELECT m.file_id, m.service_request_id FROM app.service_request_messages m WHERE m.file_id IS NOT NULL
    ),
    closed AS (
      -- Date de clôture : dernière entrée de l'historique vers le statut final ; à défaut, date d'annulation.
      -- NO_TECHNICIAN n'est pas une clôture (relance possible) ; sans date connue, rien n'est effacé.
      SELECT r.id,
             COALESCE(
               (SELECT max(h.occurred_at) FROM app.service_request_status_history h
                 WHERE h.service_request_id = r.id AND h.to_status = r.status),
               r.cancelled_at
             ) AS closed_at
        FROM app.service_requests r
       WHERE r.status IN ('COMPLETED', 'CANCELLED')
    )
    SELECT f.id, f.storage_key::text, f.created_at
      FROM media
      JOIN closed c ON c.id = media.service_request_id
      JOIN app.files f ON f.id = media.file_id
     WHERE f.purged_at IS NULL
       AND c.closed_at IS NOT NULL
       AND greatest(c.closed_at, f.created_at) < now() - interval '7 days'
       -- Jamais un fichier conservé par ailleurs (justificatif, document d'équipement, photo d'accès ou de profil)
       AND NOT EXISTS (SELECT 1 FROM app.equipment_documents d WHERE d.file_id = f.id)
       AND NOT EXISTS (SELECT 1 FROM app.technician_documents d WHERE d.file_id = f.id)
       AND NOT EXISTS (SELECT 1 FROM app.establishments e WHERE e.access_photo_file_id = f.id)
       AND NOT EXISTS (SELECT 1 FROM app.technician_profiles t WHERE t.photo_file_id = f.id)
  $$;
REVOKE ALL ON FUNCTION app.media_retention_candidates() FROM PUBLIC;

-- Lot de fichiers à effacer du stockage (les plus anciens d'abord)
CREATE FUNCTION app.media_retention_due(p_limit integer) RETURNS TABLE (file_id uuid, storage_key text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT c.file_id, c.storage_key FROM app.media_retention_candidates() c
     ORDER BY c.created_at, c.file_id
     LIMIT least(greatest(p_limit, 0), 1000)
  $$;
REVOKE ALL ON FUNCTION app.media_retention_due(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.media_retention_due(integer) TO app_runtime;

-- Marque comme effacés les fichiers donnés, seulement s'ils sont toujours à échéance (vérifié dans la même requête)
CREATE FUNCTION app.mark_media_purged(p_file_ids uuid[]) RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    WITH marked AS (
      UPDATE app.files f SET purged_at = now(), updated_at = now()
       WHERE f.id = ANY (p_file_ids)
         AND f.id IN (SELECT c.file_id FROM app.media_retention_candidates() c)
      RETURNING 1
    )
    SELECT count(*)::integer FROM marked
  $$;
REVOKE ALL ON FUNCTION app.mark_media_purged(uuid[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.mark_media_purged(uuid[]) TO app_runtime;
