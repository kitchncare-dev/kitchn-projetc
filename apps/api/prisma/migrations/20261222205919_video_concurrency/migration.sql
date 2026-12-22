-- This is an empty migration.

-- Vidéos (ADR 0026, amendement du 2026-12-22) : au plus p_max_active conversions en cours en même temps, pour
-- maîtriser le coût et les quotas lors d'un pic. Au-delà, la vidéo attend dans la file : une exécution en cours la
-- prendra en finissant la sienne (elle enchaîne jusqu'à épuisement), sinon le balayage du worker relance le job.
-- Une vidéo « en cours » est une vidéo PROCESSING dont le bail court encore (une erreur passagère garde sa place
-- pendant ses 2 minutes d'attente ; une exécution arrêtée la garde jusqu'à la fin de son bail).
-- La fonction à un argument reste pour la version précédente de l'application ; à retirer dans une PR ultérieure.
CREATE FUNCTION app.video_claim(p_lease_seconds integer, p_max_active integer)
  RETURNS TABLE (file_id uuid, organization_id uuid, source_key text, storage_key text, attempts integer)
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
  BEGIN
    -- Une prise à la fois : sans ce verrou, deux exécutions simultanées compteraient la même place libre
    PERFORM pg_advisory_xact_lock(hashtext('app.video_claim'));
    IF (SELECT count(*)
          FROM app.files f
          JOIN app.video_conversions c ON c.file_id = f.id
         WHERE f.media_status = 'PROCESSING' AND f.purged_at IS NULL AND c.lease_until >= now())
       >= greatest(p_max_active, 1) THEN
      RETURN;
    END IF;
    RETURN QUERY SELECT * FROM app.video_claim(p_lease_seconds);
  END
  $$;
REVOKE ALL ON FUNCTION app.video_claim(integer, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.video_claim(integer, integer) TO app_runtime;
