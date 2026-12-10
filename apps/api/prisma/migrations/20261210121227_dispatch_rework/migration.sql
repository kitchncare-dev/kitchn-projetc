-- AlterTable
ALTER TABLE "assignments" ADD COLUMN     "technician_fee_cents" INTEGER;

-- AlterTable
ALTER TABLE "dispatch_rounds" ADD COLUMN     "generation" INTEGER NOT NULL DEFAULT 1,
ADD COLUMN     "technician_fee_cents" INTEGER;

-- AlterTable
ALTER TABLE "dispatch_settings" ADD COLUMN     "travel_fee_commission_percent" INTEGER NOT NULL DEFAULT 0;

-- AlterTable
ALTER TABLE "service_requests" ADD COLUMN     "deleted_at" TIMESTAMPTZ(6),
ADD COLUMN     "deleted_by" UUID,
ADD COLUMN     "search_generation" INTEGER NOT NULL DEFAULT 1;

-- AlterTable
ALTER TABLE "technician_offers" ADD COLUMN     "notified_at" TIMESTAMPTZ(6),
ADD COLUMN     "technician_fee_cents" INTEGER,
ADD COLUMN     "zone" "dispatch_zone";

-- AlterTable
ALTER TABLE "technician_profiles" ADD COLUMN     "offline_until" TIMESTAMPTZ(6),
ADD COLUMN     "online_until" TIMESTAMPTZ(6);

-- ---------------------------------------------------------------------------
-- Ajouts manuels (refonte de la diffusion, 2026-12-10)
-- ---------------------------------------------------------------------------

-- Contraintes
ALTER TABLE "dispatch_settings" ADD CONSTRAINT "dispatch_settings_commission"
  CHECK ("travel_fee_commission_percent" BETWEEN 0 AND 100);
ALTER TABLE "dispatch_rounds" ADD CONSTRAINT "dispatch_rounds_generation"
  CHECK ("generation" >= 1 AND ("technician_fee_cents" IS NULL OR "technician_fee_cents" >= 0));
ALTER TABLE "technician_offers" ADD CONSTRAINT "technician_offers_technician_fee"
  CHECK ("technician_fee_cents" IS NULL OR "technician_fee_cents" >= 0);
ALTER TABLE "technician_offers" ADD CONSTRAINT "technician_offers_notified_at"
  CHECK ("notified_at" IS NULL OR "notified");
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_technician_fee"
  CHECK ("technician_fee_cents" IS NULL OR "technician_fee_cents" >= 0);
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_search_generation"
  CHECK ("search_generation" >= 1);
-- Une demande supprimée est annulée (elle ne bloque plus l'équipement), avec l'auteur de la suppression
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_deleted"
  CHECK (("deleted_at" IS NULL) = ("deleted_by" IS NULL) AND ("deleted_at" IS NULL OR "status" = 'CANCELLED'));

-- Reprise des données : commission nulle jusqu'ici, recherche relancée plus chère = deuxième recherche
UPDATE "technician_offers" SET "technician_fee_cents" = "travel_fee_cents";
UPDATE "dispatch_rounds" SET "technician_fee_cents" = "travel_fee_cents";
UPDATE "assignments" a SET "technician_fee_cents" = o."travel_fee_cents"
  FROM "technician_offers" o WHERE o."id" = a."offer_id";
UPDATE "service_requests" SET "search_generation" = 2 WHERE "price_increase_status" = 'ACCEPTED';
UPDATE "dispatch_rounds" SET "generation" = 2 WHERE "price_increased";
UPDATE "technician_offers" SET "notified_at" = "created_at" WHERE "notified";

-- ---------------------------------------------------------------------------
-- Candidats (F11, F14) : les horaires ne filtrent plus les demandes immédiates (2026-12-10). Un technicien
-- hors de ses horaires voit les demandes, sans notification, et doit passer en ligne pour accepter.
-- p_check_hours : horaires vérifiés à p_at (demande planifiée, au créneau). Les indisponibilités déclarées
-- excluent toujours le technicien à p_at.
-- DEFAULT true : la version précédente de l'API (5 arguments) garde son comportement pendant le déploiement.
-- ---------------------------------------------------------------------------
DROP FUNCTION app.find_technician_candidates(app.geography, text, uuid, uuid, timestamptz);
CREATE FUNCTION app.find_technician_candidates(
  p_location app.geography,
  p_department_code text,
  p_equipment_type_id uuid,
  p_category_id uuid,
  p_at timestamptz,
  p_check_hours boolean DEFAULT true
) RETURNS TABLE (technician_profile_id uuid, organization_id uuid, distance_m double precision)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    WITH RECURSIVE target_categories AS (
      SELECT c.id, c.parent_id FROM app.equipment_categories c
      WHERE c.id = COALESCE(p_category_id, (SELECT t.category_id FROM app.equipment_types t WHERE t.id = p_equipment_type_id))
      UNION
      SELECT c.id, c.parent_id FROM app.equipment_categories c JOIN target_categories tc ON c.id = tc.parent_id
    )
    SELECT p.id, p.organization_id,
           CASE WHEN p_location IS NULL THEN NULL ELSE app.ST_Distance(a.location, p_location) END
    FROM app.technician_profiles p
    JOIN app.organizations o ON o.id = p.organization_id AND o.status = 'ACTIVE'
    JOIN app.technician_service_areas a ON a.technician_profile_id = p.id
    LEFT JOIN app.technician_availability av ON av.technician_profile_id = p.id
    WHERE p.verification_status = 'ACCEPTED'
      AND p.is_available
      AND (
        (p_location IS NOT NULL AND app.ST_DWithin(a.location, p_location, a.radius_km * 1000.0))
        OR (p_department_code IS NOT NULL AND p_department_code = ANY (a.department_codes))
      )
      AND (
        (p_equipment_type_id IS NULL AND p_category_id IS NULL)
        OR EXISTS (
          SELECT 1 FROM app.technician_skills s
          WHERE s.technician_profile_id = p.id AND s.removed_at IS NULL
            AND ((p_equipment_type_id IS NOT NULL AND s.equipment_type_id = p_equipment_type_id)
              OR s.category_id IN (SELECT tc.id FROM target_categories tc))
        )
      )
      AND (
        p_at IS NULL OR NOT EXISTS (
          SELECT 1 FROM app.technician_calendar_blocks b
          WHERE b.technician_profile_id = p.id AND b.cancelled_at IS NULL
            AND b.starts_at <= p_at AND b.ends_at > p_at
        )
      )
      AND (
        p_at IS NULL OR NOT p_check_hours
        OR av.weekly_hours IS NULL OR jsonb_array_length(av.weekly_hours) = 0
        OR EXISTS (
          SELECT 1 FROM jsonb_array_elements(av.weekly_hours) h
          WHERE (h->>'weekday')::int = extract(isodow FROM p_at AT TIME ZONE 'Europe/Paris')::int
            AND (p_at AT TIME ZONE 'Europe/Paris')::time >= (h->>'start')::time
            AND (p_at AT TIME ZONE 'Europe/Paris')::time < (h->>'end')::time
        )
      )
    ORDER BY 3 NULLS LAST, 1
  $$;
REVOKE ALL ON FUNCTION app.find_technician_candidates(app.geography, text, uuid, uuid, timestamptz, boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.find_technician_candidates(app.geography, text, uuid, uuid, timestamptz, boolean) TO app_runtime;

-- ---------------------------------------------------------------------------
-- Présence des techniciens (F14, 2026-12-10) à p_at :
--   - pendant une plage de ses horaires déclarés (heure de Paris, [début, fin[), hors indisponibilité : en ligne,
--     sauf pause (offline_until > p_at) ;
--   - en dehors : en ligne seulement jusqu'à online_until (30 min après le bouton, prolongées par l'activité).
-- Sans horaires déclarés : en ligne par le bouton seulement. slot_end : fin de la plage en cours (ou null).
-- Ne renvoie que des identifiants et des dates : la RLS des tables des techniciens reste fermée.
-- ---------------------------------------------------------------------------
CREATE FUNCTION app.technician_presence(p_profile_ids uuid[], p_at timestamptz)
  RETURNS TABLE (technician_profile_id uuid, online boolean, source text, until timestamptz, slot_end timestamptz)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    WITH base AS (
      SELECT p.id, p.online_until, p.offline_until,
        EXISTS (
          SELECT 1 FROM app.technician_calendar_blocks b
          WHERE b.technician_profile_id = p.id AND b.cancelled_at IS NULL
            AND b.starts_at <= p_at AND b.ends_at > p_at
        ) AS absent,
        (
          SELECT max((((p_at AT TIME ZONE 'Europe/Paris')::date + (h->>'end')::time) AT TIME ZONE 'Europe/Paris'))
          FROM app.technician_availability av, jsonb_array_elements(av.weekly_hours) h
          WHERE av.technician_profile_id = p.id
            AND (h->>'weekday')::int = extract(isodow FROM p_at AT TIME ZONE 'Europe/Paris')::int
            AND (p_at AT TIME ZONE 'Europe/Paris')::time >= (h->>'start')::time
            AND (p_at AT TIME ZONE 'Europe/Paris')::time < (h->>'end')::time
        ) AS slot_end
      FROM app.technician_profiles p
      WHERE p.id = ANY (p_profile_ids)
    ), state AS (
      SELECT id, slot_end,
        (slot_end IS NOT NULL AND NOT absent AND NOT COALESCE(offline_until > p_at, false)) AS by_hours,
        COALESCE(online_until > p_at, false) AS by_button,
        online_until
      FROM base
    )
    SELECT id, by_hours OR by_button,
      CASE WHEN by_button THEN 'BUTTON' WHEN by_hours THEN 'HOURS' END,
      CASE
        WHEN by_hours AND by_button THEN greatest(slot_end, online_until)
        WHEN by_hours THEN slot_end
        WHEN by_button THEN online_until
      END,
      slot_end
    FROM state
  $$;
REVOKE ALL ON FUNCTION app.technician_presence(uuid[], timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.technician_presence(uuid[], timestamptz) TO app_runtime;
