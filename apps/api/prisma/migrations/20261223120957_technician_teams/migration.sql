-- AlterEnum
ALTER TYPE "technician_structure" ADD VALUE 'CHR';

-- DropIndex
DROP INDEX "organizations_siret_key";

-- AlterTable
ALTER TABLE "technician_profiles" ADD COLUMN     "left_team_at" TIMESTAMPTZ(6),
ADD COLUMN     "team_member" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "must_change_password" BOOLEAN NOT NULL DEFAULT false;

-- CreateIndex
CREATE UNIQUE INDEX "organizations_siret_type_key" ON "organizations"("siret", "type");


-- ===========================================================================
-- Complété à la main : équipes techniciennes (société de réparation, CHR ; R14)
-- ===========================================================================

-- Permission de gérer l'équipe : créer et retirer ses techniciens, accepter une proposition pour l'un d'eux,
-- réaffecter une mission avant le départ, voir les propositions et missions de l'équipe. Propriétaire seulement.
INSERT INTO "permissions" ("code", "description") VALUES
  ('technician.manage', 'Gérer l’équipe technicienne : techniciens, propositions et missions de l’équipe')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES ('TECHNICIAN_OWNER', 'technician.manage')) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT DO NOTHING;

-- Un technicien retiré de son équipe ne reçoit plus de propositions (même s'il était « disponible »)
CREATE OR REPLACE FUNCTION app.find_technician_candidates(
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
      AND p.left_team_at IS NULL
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
