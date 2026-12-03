-- F11 : compétences, zone d'intervention et disponibilités des techniciens (docs/fonctionnalites/F11-competences-zones-disponibilites.md).
-- Généré par « prisma migrate dev --create-only », puis complété à la main : extension PostGIS (en tête,
-- avant les colonnes geography), contraintes CHECK, droits, RLS, fonction de recherche des techniciens (pour F14).

-- Positions et distances (ADR 0003, ADR 0009). Créée dans le schéma « app » pour que ses types et fonctions
-- y soient visibles (comme citext).
CREATE EXTENSION IF NOT EXISTS postgis SCHEMA app;

-- CreateEnum
CREATE TYPE "technician_calendar_block_kind" AS ENUM ('TIME_OFF');

-- AlterTable
ALTER TABLE "establishments" ADD COLUMN     "geocoded_at" TIMESTAMPTZ(6),
ADD COLUMN     "location" geography(Point, 4326);

-- CreateTable
CREATE TABLE "technician_skills" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "technician_profile_id" UUID NOT NULL,
    "category_id" UUID,
    "equipment_type_id" UUID,
    "removed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "technician_skills_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technician_service_areas" (
    "technician_profile_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "address_line1" VARCHAR(200) NOT NULL,
    "address_line2" VARCHAR(200),
    "postal_code" VARCHAR(20) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "country_code" CHAR(2) NOT NULL DEFAULT 'FR',
    "department_code" VARCHAR(3) NOT NULL,
    "location" geography(Point, 4326) NOT NULL,
    "radius_km" INTEGER NOT NULL,
    "department_codes" VARCHAR(3)[] DEFAULT ARRAY[]::VARCHAR(3)[],
    "geocoded_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "technician_service_areas_pkey" PRIMARY KEY ("technician_profile_id")
);

-- CreateTable
CREATE TABLE "technician_availability" (
    "technician_profile_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "weekly_hours" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "technician_availability_pkey" PRIMARY KEY ("technician_profile_id")
);

-- CreateTable
CREATE TABLE "technician_calendar_blocks" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "technician_profile_id" UUID NOT NULL,
    "kind" "technician_calendar_block_kind" NOT NULL DEFAULT 'TIME_OFF',
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "reason" VARCHAR(200),
    "created_by" UUID NOT NULL,
    "cancelled_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "technician_calendar_blocks_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "establishments_location_idx" ON "establishments" USING GIST ("location");

-- CreateIndex
CREATE INDEX "technician_skills_technician_profile_id_organization_id_idx" ON "technician_skills"("technician_profile_id", "organization_id");

-- CreateIndex
CREATE INDEX "technician_skills_organization_id_idx" ON "technician_skills"("organization_id");

-- CreateIndex
CREATE INDEX "technician_skills_category_id_idx" ON "technician_skills"("category_id");

-- CreateIndex
CREATE INDEX "technician_skills_equipment_type_id_idx" ON "technician_skills"("equipment_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "technician_skills_technician_profile_id_category_id_key" ON "technician_skills"("technician_profile_id", "category_id");

-- CreateIndex
CREATE UNIQUE INDEX "technician_skills_technician_profile_id_equipment_type_id_key" ON "technician_skills"("technician_profile_id", "equipment_type_id");

-- CreateIndex
CREATE INDEX "technician_service_areas_organization_id_idx" ON "technician_service_areas"("organization_id");

-- CreateIndex
CREATE INDEX "technician_service_areas_location_idx" ON "technician_service_areas" USING GIST ("location");

-- CreateIndex
CREATE UNIQUE INDEX "technician_service_areas_technician_profile_id_organization_key" ON "technician_service_areas"("technician_profile_id", "organization_id");

-- CreateIndex
CREATE INDEX "technician_availability_organization_id_idx" ON "technician_availability"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "technician_availability_technician_profile_id_organization__key" ON "technician_availability"("technician_profile_id", "organization_id");

-- CreateIndex
CREATE INDEX "technician_calendar_blocks_technician_profile_id_organizati_idx" ON "technician_calendar_blocks"("technician_profile_id", "organization_id");

-- CreateIndex
CREATE INDEX "technician_calendar_blocks_organization_id_idx" ON "technician_calendar_blocks"("organization_id");

-- CreateIndex
CREATE INDEX "technician_calendar_blocks_technician_profile_id_ends_at_idx" ON "technician_calendar_blocks"("technician_profile_id", "ends_at");

-- CreateIndex
CREATE INDEX "technician_calendar_blocks_created_by_idx" ON "technician_calendar_blocks"("created_by");

-- AddForeignKey
ALTER TABLE "technician_skills" ADD CONSTRAINT "technician_skills_technician_profile_id_organization_id_fkey" FOREIGN KEY ("technician_profile_id", "organization_id") REFERENCES "technician_profiles"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_skills" ADD CONSTRAINT "technician_skills_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "equipment_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_skills" ADD CONSTRAINT "technician_skills_equipment_type_id_fkey" FOREIGN KEY ("equipment_type_id") REFERENCES "equipment_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_service_areas" ADD CONSTRAINT "technician_service_areas_technician_profile_id_organizatio_fkey" FOREIGN KEY ("technician_profile_id", "organization_id") REFERENCES "technician_profiles"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_availability" ADD CONSTRAINT "technician_availability_technician_profile_id_organization_fkey" FOREIGN KEY ("technician_profile_id", "organization_id") REFERENCES "technician_profiles"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_calendar_blocks" ADD CONSTRAINT "technician_calendar_blocks_technician_profile_id_organizat_fkey" FOREIGN KEY ("technician_profile_id", "organization_id") REFERENCES "technician_profiles"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_calendar_blocks" ADD CONSTRAINT "technician_calendar_blocks_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Ajouts manuels (non produits par Prisma) : F11
-- ===========================================================================

-- Une compétence vise soit une catégorie (et tout ce qu'elle contient), soit un type d'équipement précis
ALTER TABLE "technician_skills" ADD CONSTRAINT "technician_skills_target_check"
  CHECK (num_nonnulls("category_id", "equipment_type_id") = 1);

-- Zone : France métropolitaine uniquement au lancement (R13) ; départements 01 à 95, 2A et 2B (pas de 20)
ALTER TABLE "technician_service_areas" ADD CONSTRAINT "technician_service_areas_territory_check"
  CHECK (
    "country_code" = 'FR'
    AND "department_code" ~ '^(0[1-9]|1[0-9]|2[1-9AB]|[3-8][0-9]|9[0-5])$'
    AND "department_codes" IS NOT NULL
    AND cardinality("department_codes") <= 96
    AND array_to_string("department_codes", ',') ~ '^((0[1-9]|1[0-9]|2[1-9AB]|[3-8][0-9]|9[0-5])(,(0[1-9]|1[0-9]|2[1-9AB]|[3-8][0-9]|9[0-5]))*)?$'
  );
ALTER TABLE "technician_service_areas" ADD CONSTRAINT "technician_service_areas_radius_check"
  CHECK ("radius_km" BETWEEN 1 AND 200);
ALTER TABLE "technician_service_areas" ADD CONSTRAINT "technician_service_areas_texts_check"
  CHECK (
    length(btrim("address_line1")) > 0 AND length(btrim("postal_code")) > 0 AND length(btrim("city")) > 0
    AND ("address_line2" IS NULL OR length(btrim("address_line2")) > 0)
  );

ALTER TABLE "technician_availability" ADD CONSTRAINT "technician_availability_weekly_hours_check"
  CHECK (jsonb_typeof("weekly_hours") = 'array');

ALTER TABLE "technician_calendar_blocks" ADD CONSTRAINT "technician_calendar_blocks_period_check"
  CHECK ("ends_at" > "starts_at" AND ("reason" IS NULL OR length(btrim("reason")) > 0));

-- Droits de l'API (ADR 0006) : pas de DELETE (retrait d'une compétence, annulation d'une absence = mises à jour)
GRANT SELECT, INSERT, UPDATE ON "technician_skills", "technician_service_areas", "technician_availability", "technician_calendar_blocks" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007) : le technicien (membre de son organisation) gère sa couverture ;
-- l'administration la lit (admin:technician.read ou .verify). Les restaurateurs n'y ont pas accès :
-- la recherche des techniciens (F14) passe par la fonction ci-dessous, qui ne renvoie que des identifiants.
-- ---------------------------------------------------------------------------
ALTER TABLE "technician_skills" ENABLE ROW LEVEL SECURITY;
CREATE POLICY technician_skills_member ON "technician_skills" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY technician_skills_admin_select ON "technician_skills" FOR SELECT
  USING (app.has_platform_permission('admin:technician.read') OR app.has_platform_permission('admin:technician.verify'));

ALTER TABLE "technician_service_areas" ENABLE ROW LEVEL SECURITY;
CREATE POLICY technician_service_areas_member ON "technician_service_areas" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY technician_service_areas_admin_select ON "technician_service_areas" FOR SELECT
  USING (app.has_platform_permission('admin:technician.read') OR app.has_platform_permission('admin:technician.verify'));

ALTER TABLE "technician_availability" ENABLE ROW LEVEL SECURITY;
CREATE POLICY technician_availability_member ON "technician_availability" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY technician_availability_admin_select ON "technician_availability" FOR SELECT
  USING (app.has_platform_permission('admin:technician.read') OR app.has_platform_permission('admin:technician.verify'));

ALTER TABLE "technician_calendar_blocks" ENABLE ROW LEVEL SECURITY;
CREATE POLICY technician_calendar_blocks_member ON "technician_calendar_blocks" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY technician_calendar_blocks_admin_select ON "technician_calendar_blocks" FOR SELECT
  USING (app.has_platform_permission('admin:technician.read') OR app.has_platform_permission('admin:technician.verify'));

-- ---------------------------------------------------------------------------
-- Recherche des techniciens pouvant intervenir (préparée pour F14) : profil accepté et disponible, organisation
-- active, compétent pour le type ou la catégorie (une compétence sur une catégorie couvre ses sous-catégories et
-- leurs types), dans la zone (rayon autour de l'adresse de départ, ou département couvert en entier) et, si p_at
-- est donné, dans ses horaires habituels (heure de Paris) et hors indisponibilité. Ne renvoie que des
-- identifiants et la distance : la RLS des tables des techniciens reste fermée aux autres organisations.
-- La conformité des justificatifs (R20) est contrôlée ensuite par l'API.
-- ---------------------------------------------------------------------------
CREATE FUNCTION app.find_technician_candidates(
  p_location app.geography,
  p_department_code text,
  p_equipment_type_id uuid,
  p_category_id uuid,
  p_at timestamptz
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
        p_at IS NULL OR (
          NOT EXISTS (
            SELECT 1 FROM app.technician_calendar_blocks b
            WHERE b.technician_profile_id = p.id AND b.cancelled_at IS NULL
              AND b.starts_at <= p_at AND b.ends_at > p_at
          )
          AND (
            av.weekly_hours IS NULL OR jsonb_array_length(av.weekly_hours) = 0
            OR EXISTS (
              SELECT 1 FROM jsonb_array_elements(av.weekly_hours) h
              WHERE (h->>'weekday')::int = extract(isodow FROM p_at AT TIME ZONE 'Europe/Paris')::int
                AND (p_at AT TIME ZONE 'Europe/Paris')::time >= (h->>'start')::time
                AND (p_at AT TIME ZONE 'Europe/Paris')::time < (h->>'end')::time
            )
          )
        )
      )
    ORDER BY 3 NULLS LAST, 1
  $$;
REVOKE ALL ON FUNCTION app.find_technician_candidates(app.geography, text, uuid, uuid, timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.find_technician_candidates(app.geography, text, uuid, uuid, timestamptz) TO app_runtime;
