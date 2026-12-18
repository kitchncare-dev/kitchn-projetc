-- This is an empty migration.-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma) : F29, indicateurs de la plateforme (console d'administration)
-- ---------------------------------------------------------------------------

-- Permission de la route GET /v1/admin/kpis (catalogue : docs/architecture/routes.md).
-- SUPER_ADMIN la possède implicitement ; les autres rôles la reçoivent depuis la page « Rôles ».
INSERT INTO "permissions" ("code", "description") VALUES
  ('admin:analytics.read', 'Consulter les indicateurs de la plateforme (activité, délais, montants engagés, qualité)')
ON CONFLICT ("code") DO NOTHING;

-- Indicateurs agrégés de toute la plateforme (ADR 0007) : lecture étroite par une fonction SECURITY DEFINER plutôt
-- que des politiques de lecture sur chaque table ; elle ne renvoie que des nombres, jamais une ligne, et vérifie
-- elle-même la permission (app_runtime peut l'appeler directement). Définitions : docs/fonctionnalites/F29-analytics-pilotage.md.
-- Période [p_from, p_to[ ; « maintenant » : p_now.
CREATE FUNCTION app.platform_kpis(p_from timestamptz, p_to timestamptz, p_now timestamptz)
  RETURNS TABLE (
    requests_submitted integer,
    requests_urgent integer,
    requests_searching integer,
    requests_assigned integer,
    requests_completed integer,
    requests_cancelled integer,
    requests_no_technician integer,
    median_acceptance_minutes numeric,
    median_arrival_minutes numeric,
    median_closure_minutes numeric,
    travel_count integer,
    travel_amount_cents bigint,
    travel_technician_cents bigint,
    repairs_count integer,
    repairs_amount_cents bigint,
    quotes_accepted integer,
    quotes_declined integer,
    reviews_count integer,
    punctuality_average numeric,
    competence_average numeric,
    technicians_active integer,
    technician_signups integer,
    customer_signups integer,
    technicians_verified integer,
    technicians_online integer,
    dossiers_to_review integer,
    requests_searching_now integer
  )
  LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = app, pg_temp
AS $$
BEGIN
  IF NOT app.has_platform_permission('admin:analytics.read') THEN
    RAISE EXCEPTION 'admin:analytics.read requis' USING ERRCODE = 'insufficient_privilege';
  END IF;
  RETURN QUERY
  WITH sr AS (
    -- Demandes envoyées sur la période (ni brouillon, ni supprimée)
    SELECT r.id, r.status, r.urgency, r.submitted_at
    FROM service_requests r
    WHERE r.submitted_at >= p_from AND r.submitted_at < p_to
      AND r.status <> 'DRAFT' AND r.deleted_at IS NULL
  ),
  first_assignment AS (
    SELECT DISTINCT ON (a.service_request_id) a.service_request_id, a.assigned_at
    FROM assignments a JOIN sr ON sr.id = a.service_request_id
    ORDER BY a.service_request_id, a.assigned_at
  ),
  first_arrival AS (
    -- Délais d'arrivée et de clôture : hors demandes planifiées, qui fausseraient la médiane
    SELECT DISTINCT ON (a.service_request_id) a.service_request_id, a.assigned_at, a.arrival_confirmed_at
    FROM assignments a JOIN sr ON sr.id = a.service_request_id
    WHERE a.arrival_confirmed_at IS NOT NULL AND sr.urgency <> 'SCHEDULED'
    ORDER BY a.service_request_id, a.arrival_confirmed_at
  ),
  closure AS (
    SELECT a.service_request_id, sr.submitted_at, coalesce(a.ended_at, a.updated_at) AS closed_at
    FROM assignments a JOIN sr ON sr.id = a.service_request_id
    WHERE a.status = 'COMPLETED' AND sr.urgency <> 'SCHEDULED'
  ),
  travel AS (
    -- Déplacements engagés : dus à l'arrivée validée sur la période (comme les pages finance)
    SELECT r.travel_fee_cents AS amount, coalesce(a.technician_fee_cents, r.travel_fee_cents) AS technician
    FROM assignments a JOIN service_requests r ON r.id = a.service_request_id
    WHERE a.arrival_confirmed_at >= p_from AND a.arrival_confirmed_at < p_to
  ),
  repairs AS (
    -- Réparations engagées : devis accepté (immédiat) ou planifié sur la période, version en vigueur
    SELECT q.id, v.total_cents
    FROM quotes q
    JOIN quote_versions v ON v.quote_id = q.id AND v.number = q.current_version
    WHERE q.status IN ('ACCEPTED', 'SCHEDULED')
      AND (SELECT min(h.occurred_at) FROM quote_status_history h
           WHERE h.quote_id = q.id AND h.to_status IN ('ACCEPTED', 'SCHEDULED')) >= p_from
      AND (SELECT min(h.occurred_at) FROM quote_status_history h
           WHERE h.quote_id = q.id AND h.to_status IN ('ACCEPTED', 'SCHEDULED')) < p_to
  ),
  verified AS (
    SELECT tp.id FROM technician_profiles tp WHERE tp.verification_status = 'ACCEPTED'
  )
  SELECT
    (SELECT count(*)::int FROM sr),
    (SELECT count(*)::int FROM sr WHERE sr.urgency = 'URGENT'),
    (SELECT count(*)::int FROM sr WHERE sr.status = 'SUBMITTED'),
    (SELECT count(*)::int FROM sr WHERE sr.status IN ('ASSIGNED', 'IN_PROGRESS')),
    (SELECT count(*)::int FROM sr WHERE sr.status = 'COMPLETED'),
    (SELECT count(*)::int FROM sr WHERE sr.status = 'CANCELLED'),
    (SELECT count(*)::int FROM sr WHERE sr.status = 'NO_TECHNICIAN'),
    (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM f.assigned_at - sr.submitted_at)) / 60)::numeric, 1)
       FROM first_assignment f JOIN sr ON sr.id = f.service_request_id),
    (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM f.arrival_confirmed_at - f.assigned_at)) / 60)::numeric, 1)
       FROM first_arrival f),
    (SELECT round((percentile_cont(0.5) WITHIN GROUP (ORDER BY extract(epoch FROM c.closed_at - c.submitted_at)) / 60)::numeric, 1)
       FROM closure c),
    (SELECT count(*)::int FROM travel),
    (SELECT coalesce(sum(travel.amount), 0)::bigint FROM travel),
    (SELECT coalesce(sum(travel.technician), 0)::bigint FROM travel),
    (SELECT count(*)::int FROM repairs),
    (SELECT coalesce(sum(repairs.total_cents), 0)::bigint FROM repairs),
    -- Devis envoyés sur la période et tranchés : acceptés (immédiat ou créneau choisi) ou refusés / expirés
    (SELECT count(*)::int FROM quotes q WHERE q.created_at >= p_from AND q.created_at < p_to
       AND q.status IN ('ACCEPTED', 'SCHEDULED')),
    (SELECT count(*)::int FROM quotes q WHERE q.created_at >= p_from AND q.created_at < p_to
       AND q.status IN ('REFUSED', 'EXPIRED')),
    (SELECT count(*)::int FROM service_request_reviews rv WHERE rv.created_at >= p_from AND rv.created_at < p_to),
    (SELECT round(avg(rv.punctuality_rating)::numeric, 2) FROM service_request_reviews rv
       WHERE rv.created_at >= p_from AND rv.created_at < p_to),
    (SELECT round(avg(rv.competence_rating)::numeric, 2) FROM service_request_reviews rv
       WHERE rv.created_at >= p_from AND rv.created_at < p_to),
    (SELECT count(DISTINCT a.technician_profile_id)::int FROM assignments a
       WHERE a.assigned_at >= p_from AND a.assigned_at < p_to),
    (SELECT count(*)::int FROM technician_profiles tp WHERE tp.submitted_at >= p_from AND tp.submitted_at < p_to),
    (SELECT count(*)::int FROM organizations o WHERE o.type = 'CUSTOMER' AND o.created_at >= p_from AND o.created_at < p_to),
    (SELECT count(*)::int FROM verified),
    (SELECT count(*)::int FROM app.technician_presence(ARRAY(SELECT verified.id FROM verified), p_now) p WHERE p.online),
    (SELECT count(*)::int FROM technician_profiles tp WHERE tp.verification_status IN ('SUBMITTED', 'IN_REVIEW')),
    (SELECT count(*)::int FROM service_requests r WHERE r.status = 'SUBMITTED' AND r.deleted_at IS NULL);
END;
$$;

REVOKE ALL ON FUNCTION app.platform_kpis(timestamptz, timestamptz, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.platform_kpis(timestamptz, timestamptz, timestamptz) TO app_runtime;
