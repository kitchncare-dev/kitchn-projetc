-- CreateEnum
CREATE TYPE "file_media_status" AS ENUM ('UPLOADING', 'PENDING', 'PROCESSING', 'READY', 'FAILED');

-- AlterTable
ALTER TABLE "files" ADD COLUMN     "duration_ms" INTEGER,
ADD COLUMN     "height" INTEGER,
ADD COLUMN     "media_status" "file_media_status" NOT NULL DEFAULT 'READY',
ADD COLUMN     "poster_storage_key" VARCHAR(320),
ADD COLUMN     "width" INTEGER,
ALTER COLUMN "sha256" DROP NOT NULL;

-- CreateTable
CREATE TABLE "video_conversions" (
    "file_id" UUID NOT NULL,
    "source_key" VARCHAR(300) NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "lease_until" TIMESTAMPTZ(6),
    "failure_reason" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "video_conversions_pkey" PRIMARY KEY ("file_id")
);

-- AddForeignKey
ALTER TABLE "video_conversions" ADD CONSTRAINT "video_conversions_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Vidéos (ADR 0026) : envoi direct au bucket des sources, conversion par le job my-api-video.
-- ---------------------------------------------------------------------------

-- Taille : 10 Mo pour un fichier déposé par l'API ; une vidéo porte la taille de sa source (500 Mo au plus) tant
-- qu'elle n'est pas convertie, puis celle du MP4 produit.
ALTER TABLE "files" DROP CONSTRAINT "files_size_check";
ALTER TABLE "files" ADD CONSTRAINT "files_size_check"
  CHECK ("size_bytes" > 0 AND ("size_bytes" <= 10485760 OR ("mime_type" = 'video/mp4' AND "size_bytes" <= 524288000)));
-- Empreinte : toujours présente, sauf pour une vidéo pas encore convertie
ALTER TABLE "files" DROP CONSTRAINT "files_sha256_check";
ALTER TABLE "files" ADD CONSTRAINT "files_sha256_check"
  CHECK (("sha256" IS NOT NULL AND "sha256" ~ '^[0-9a-f]{64}$')
         OR ("sha256" IS NULL AND "mime_type" = 'video/mp4' AND "media_status" <> 'READY'));
-- Seule une vidéo passe par les états de conversion ; une vidéo prête a sa durée et ses dimensions
ALTER TABLE "files" ADD CONSTRAINT "files_media_status_check"
  CHECK ("mime_type" = 'video/mp4' OR "media_status" = 'READY');
ALTER TABLE "files" ADD CONSTRAINT "files_video_ready_check"
  CHECK ("mime_type" <> 'video/mp4' OR "media_status" <> 'READY'
         OR ("duration_ms" > 0 AND "width" > 0 AND "height" > 0));
ALTER TABLE "video_conversions" ADD CONSTRAINT "video_conversions_attempts_check" CHECK ("attempts" >= 0);

CREATE INDEX "files_media_pending_idx" ON "files" ("created_at")
  WHERE "media_status" IN ('PENDING', 'PROCESSING');

-- Table technique : lue et écrite seulement par les fonctions ci-dessous (SECURITY DEFINER). Pas de RLS (pas
-- d'organisation propre, aucun droit pour app_runtime), ni lecture ni écriture directe.
REVOKE ALL ON "video_conversions" FROM app_runtime;

-- Fin d'envoi (API, contexte de l'utilisateur) : la source est reçue, la vidéo attend le job. Seul l'auteur de
-- l'envoi peut la déclarer reçue, une seule fois.
CREATE FUNCTION app.video_upload_received(p_file_id uuid, p_size_bytes integer, p_source_key text) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
  BEGIN
    UPDATE app.files SET media_status = 'PENDING', size_bytes = p_size_bytes, updated_at = now()
     WHERE id = p_file_id AND media_status = 'UPLOADING' AND mime_type = 'video/mp4'
       AND uploaded_by = app.current_user_id();
    IF NOT FOUND THEN
      RETURN false;
    END IF;
    INSERT INTO app.video_conversions (file_id, source_key) VALUES (p_file_id, p_source_key);
    RETURN true;
  END
  $$;
REVOKE ALL ON FUNCTION app.video_upload_received(uuid, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.video_upload_received(uuid, integer, text) TO app_runtime;

-- Job : prend la plus ancienne vidéo en attente (ou dont le bail a expiré), pour p_lease_seconds secondes.
-- Trois tentatives au plus ; plusieurs exécutions simultanées ne prennent jamais la même vidéo.
CREATE FUNCTION app.video_claim(p_lease_seconds integer)
  RETURNS TABLE (file_id uuid, organization_id uuid, source_key text, storage_key text, attempts integer)
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    WITH next AS (
      SELECT f.id
        FROM app.files f
        JOIN app.video_conversions c ON c.file_id = f.id
       WHERE f.purged_at IS NULL
         AND c.attempts < 3
         AND (f.media_status = 'PENDING'
              OR (f.media_status = 'PROCESSING' AND c.lease_until < now()))
       ORDER BY f.created_at
       LIMIT 1
       FOR UPDATE OF f, c SKIP LOCKED
    ),
    leased AS (
      UPDATE app.video_conversions c
         SET attempts = c.attempts + 1,
             lease_until = now() + make_interval(secs => greatest(p_lease_seconds, 60)),
             updated_at = now()
        FROM next WHERE c.file_id = next.id
      RETURNING c.file_id, c.source_key, c.attempts
    ),
    marked AS (
      UPDATE app.files f SET media_status = 'PROCESSING', updated_at = now()
        FROM leased WHERE f.id = leased.file_id
      RETURNING f.id, f.organization_id, f.storage_key
    )
    SELECT m.id, m.organization_id, l.source_key::text, m.storage_key::text, l.attempts
      FROM marked m JOIN leased l ON l.file_id = m.id
  $$;
REVOKE ALL ON FUNCTION app.video_claim(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.video_claim(integer) TO app_runtime;

-- Job : vidéo convertie et déposée
CREATE FUNCTION app.video_ready(p_file_id uuid, p_size_bytes integer, p_sha256 text, p_duration_ms integer,
                                p_width integer, p_height integer, p_poster_key text) RETURNS boolean
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
  BEGIN
    UPDATE app.files
       SET media_status = 'READY', size_bytes = p_size_bytes, sha256 = p_sha256, duration_ms = p_duration_ms,
           width = p_width, height = p_height, poster_storage_key = p_poster_key, updated_at = now()
     WHERE id = p_file_id AND media_status = 'PROCESSING' AND purged_at IS NULL;
    IF NOT FOUND THEN
      RETURN false;
    END IF;
    UPDATE app.video_conversions SET lease_until = NULL, failure_reason = NULL, updated_at = now()
     WHERE file_id = p_file_id;
    RETURN true;
  END
  $$;
REVOKE ALL ON FUNCTION app.video_ready(uuid, integer, text, integer, integer, integer, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.video_ready(uuid, integer, text, integer, integer, integer, text) TO app_runtime;

-- Job : échec. Définitif (source illisible, pas de piste vidéo, ou troisième tentative) : FAILED. Passager : la vidéo
-- reste PROCESSING avec un bail de 2 minutes, reprise ensuite (job relancé par le balayage du worker) ; renvoie RETRY.
CREATE FUNCTION app.video_failed(p_file_id uuid, p_reason text, p_permanent boolean) RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
  DECLARE
    v_attempts integer;
    v_status app.file_media_status;
  BEGIN
    SELECT c.attempts INTO v_attempts FROM app.video_conversions c WHERE c.file_id = p_file_id FOR UPDATE;
    IF NOT FOUND THEN
      RETURN NULL;
    END IF;
    IF p_permanent OR v_attempts >= 3 THEN
      UPDATE app.files SET media_status = 'FAILED', updated_at = now()
       WHERE id = p_file_id AND media_status = 'PROCESSING';
      UPDATE app.video_conversions
         SET lease_until = NULL, failure_reason = left(p_reason, 300), updated_at = now()
       WHERE file_id = p_file_id;
      RETURN 'FAILED';
    END IF;
    UPDATE app.video_conversions
       SET lease_until = now() + interval '2 minutes', failure_reason = left(p_reason, 300), updated_at = now()
     WHERE file_id = p_file_id;
    RETURN 'RETRY';
  END
  $$;
REVOKE ALL ON FUNCTION app.video_failed(uuid, text, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.video_failed(uuid, text, boolean) TO app_runtime;

-- Worker (balayage) : vidéos abandonnées après trois tentatives passées en échec ; renvoie le nombre de vidéos qui
-- justifient de relancer le job (en attente depuis plus de 2 minutes, ou bail expiré).
CREATE FUNCTION app.video_sweep() RETURNS integer
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
  DECLARE
    v_waiting integer;
  BEGIN
    UPDATE app.files f SET media_status = 'FAILED', updated_at = now()
      FROM app.video_conversions c
     WHERE c.file_id = f.id AND c.attempts >= 3
       AND f.media_status = 'PROCESSING' AND c.lease_until < now();
    SELECT count(*)::integer INTO v_waiting
      FROM app.files f JOIN app.video_conversions c ON c.file_id = f.id
     WHERE f.purged_at IS NULL AND c.attempts < 3
       AND ((f.media_status = 'PENDING' AND c.updated_at < now() - interval '2 minutes')
            OR (f.media_status = 'PROCESSING' AND c.lease_until < now()));
    RETURN v_waiting;
  END
  $$;
REVOKE ALL ON FUNCTION app.video_sweep() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.video_sweep() TO app_runtime;

-- Rétention (ADR 0025) : la vidéo et son image d'aperçu partent ensemble. La règle elle-même ne change pas.
DROP FUNCTION app.media_retention_due(integer);
CREATE FUNCTION app.media_retention_due(p_limit integer)
  RETURNS TABLE (file_id uuid, storage_key text, poster_storage_key text)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT c.file_id, c.storage_key, f.poster_storage_key::text
      FROM app.media_retention_candidates() c
      JOIN app.files f ON f.id = c.file_id
     ORDER BY c.created_at, c.file_id
     LIMIT least(greatest(p_limit, 0), 1000)
  $$;
REVOKE ALL ON FUNCTION app.media_retention_due(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.media_retention_due(integer) TO app_runtime;
