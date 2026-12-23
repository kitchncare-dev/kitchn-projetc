-- This is an empty migration.
-- ---------------------------------------------------------------------------
-- Analyse antivirus des PDF et des photos HEIC (ADR 0028), par le worker. Aucune table ni colonne nouvelle :
-- `files.scan_status` existe depuis F08. app_runtime n'a pas UPDATE sur « files » : trois fonctions portent la règle.
-- ---------------------------------------------------------------------------

-- Fichiers à analyser. Les photos déjà réécrites (CLEAN), les anciennes photos et les vidéos n'en font pas partie.
CREATE INDEX "files_scan_pending_idx" ON "files" ("updated_at")
  WHERE "scan_status" = 'NOT_SCANNED' AND "purged_at" IS NULL
    AND "mime_type" IN ('application/pdf', 'image/heic', 'image/heif');

-- Worker : les plus anciens d'abord ; un fichier dont l'analyse a échoué repasse derrière les autres.
CREATE FUNCTION app.files_to_scan(p_limit integer)
  RETURNS TABLE (file_id uuid, storage_key text, waiting_seconds integer)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT f.id, f.storage_key::text, extract(epoch FROM now() - f.created_at)::integer
      FROM app.files f
     WHERE f.scan_status = 'NOT_SCANNED' AND f.purged_at IS NULL
       AND f.mime_type IN ('application/pdf', 'image/heic', 'image/heif')
     ORDER BY f.updated_at, f.id
     LIMIT least(greatest(p_limit, 0), 200)
  $$;
REVOKE ALL ON FUNCTION app.files_to_scan(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.files_to_scan(integer) TO app_runtime;

-- Worker : verdict, une seule fois (jamais de retour en arrière). Renvoie de quoi prévenir le déposant ; aucune
-- ligne si le fichier avait déjà un verdict.
CREATE FUNCTION app.file_scan_result(p_file_id uuid, p_infected boolean)
  RETURNS TABLE (organization_id uuid, original_name text, user_id uuid, email text, first_name text)
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    WITH marked AS (
      UPDATE app.files f
         SET scan_status = (CASE WHEN p_infected THEN 'INFECTED' ELSE 'CLEAN' END)::app.file_scan_status,
             updated_at = now()
       WHERE f.id = p_file_id AND f.scan_status = 'NOT_SCANNED'
      RETURNING f.organization_id, f.original_name, f.uploaded_by
    )
    SELECT m.organization_id, m.original_name::text, u.id, u.email::text, u.first_name::text
      FROM marked m JOIN app.users u ON u.id = m.uploaded_by
  $$;
REVOKE ALL ON FUNCTION app.file_scan_result(uuid, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.file_scan_result(uuid, boolean) TO app_runtime;

-- Worker : analyse impossible, à refaire après les autres fichiers en attente.
CREATE FUNCTION app.file_scan_postponed(p_file_id uuid) RETURNS void
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    UPDATE app.files SET updated_at = now() WHERE id = p_file_id AND scan_status = 'NOT_SCANNED'
  $$;
REVOKE ALL ON FUNCTION app.file_scan_postponed(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.file_scan_postponed(uuid) TO app_runtime;
