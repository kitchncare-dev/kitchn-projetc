-- CreateEnum
CREATE TYPE "spare_part_condition" AS ENUM ('NEW', 'USED');

-- CreateEnum
CREATE TYPE "spare_part_status" AS ENUM ('AVAILABLE', 'WITHDRAWN');

-- CreateTable
CREATE TABLE "spare_parts" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "reference" VARCHAR(100),
    "brand" VARCHAR(100),
    "equipment_type_id" UUID,
    "condition" "spare_part_condition" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "price_cents" INTEGER,
    "description" VARCHAR(2000),
    "photo_file_id" UUID,
    "address_line1" VARCHAR(200) NOT NULL,
    "postal_code" VARCHAR(20) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "department_code" VARCHAR(3) NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "contact_name" VARCHAR(200) NOT NULL,
    "contact_phone" VARCHAR(30) NOT NULL,
    "status" "spare_part_status" NOT NULL DEFAULT 'AVAILABLE',
    "withdrawn_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spare_parts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "spare_parts_organization_id_idx" ON "spare_parts"("organization_id");

-- CreateIndex
CREATE INDEX "spare_parts_created_by_idx" ON "spare_parts"("created_by");

-- CreateIndex
CREATE INDEX "spare_parts_equipment_type_id_idx" ON "spare_parts"("equipment_type_id");

-- CreateIndex
CREATE INDEX "spare_parts_photo_file_id_idx" ON "spare_parts"("photo_file_id");

-- CreateIndex
CREATE INDEX "spare_parts_status_updated_at_idx" ON "spare_parts"("status", "updated_at");

-- CreateIndex
CREATE UNIQUE INDEX "spare_parts_id_organization_id_key" ON "spare_parts"("id", "organization_id");

-- AddForeignKey
ALTER TABLE "spare_parts" ADD CONSTRAINT "spare_parts_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spare_parts" ADD CONSTRAINT "spare_parts_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spare_parts" ADD CONSTRAINT "spare_parts_equipment_type_id_fkey" FOREIGN KEY ("equipment_type_id") REFERENCES "equipment_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spare_parts" ADD CONSTRAINT "spare_parts_photo_file_id_organization_id_fkey" FOREIGN KEY ("photo_file_id", "organization_id") REFERENCES "files"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Complété à la main (F31, pièces détachées des services techniques de CHR)
-- ===========================================================================

ALTER TABLE "spare_parts" ADD CONSTRAINT "spare_parts_values_check" CHECK (
  length(btrim("name")) > 0
  AND "quantity" BETWEEN 1 AND 100000
  AND ("price_cents" IS NULL OR "price_cents" BETWEEN 0 AND 100000000)
  AND length(btrim("contact_name")) > 0
  AND length(btrim("contact_phone")) > 0
  AND length(btrim("address_line1")) > 0
  AND length(btrim("city")) > 0
);
-- Position complète ou absente (adresse non localisée)
ALTER TABLE "spare_parts" ADD CONSTRAINT "spare_parts_location_check" CHECK (
  ("latitude" IS NULL) = ("longitude" IS NULL)
  AND ("latitude" IS NULL OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180))
);
-- Retirée ⇔ date de retrait
ALTER TABLE "spare_parts" ADD CONSTRAINT "spare_parts_withdrawn_check" CHECK (
  ("status" = 'WITHDRAWN') = ("withdrawn_at" IS NOT NULL)
);

-- Vendeurs dont les pièces sont visibles : service technique de CHR actif, dossier accepté. SECURITY DEFINER : les
-- organisations et dossiers des autres ne sont pas lisibles sous RLS. Une suspension masque ses pièces aussitôt.
CREATE FUNCTION app.spare_part_sellers()
  RETURNS TABLE (organization_id uuid, name varchar)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT o.id, coalesce(o.trade_name, o.legal_name)::varchar
    FROM app.organizations o
    JOIN app.technician_profiles p ON p.organization_id = o.id AND NOT p.team_member
    WHERE o.type = 'TECHNICIAN' AND o.technician_structure = 'CHR'
      AND o.status = 'ACTIVE' AND o.archived_at IS NULL
      AND p.verification_status = 'ACCEPTED'
  $$;

-- Photos des pièces visibles (même règle que les pièces)
CREATE FUNCTION app.visible_spare_part_photo_file_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT s.photo_file_id FROM app.spare_parts s
    WHERE s.photo_file_id IS NOT NULL AND s.status = 'AVAILABLE'
      AND s.organization_id IN (SELECT organization_id FROM app.spare_part_sellers())
  $$;

REVOKE ALL ON FUNCTION app.spare_part_sellers(), app.visible_spare_part_photo_file_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.spare_part_sellers(), app.visible_spare_part_photo_file_ids() TO app_runtime;

-- Isolation (ADR 0007) : l'organisation gère les siennes ; tout utilisateur connecté lit les pièces disponibles des
-- vendeurs acceptés (décision du propriétaire du 2026-12-23 : « tout le monde »).
ALTER TABLE "spare_parts" ENABLE ROW LEVEL SECURITY;
CREATE POLICY spare_parts_member ON "spare_parts" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY spare_parts_published ON "spare_parts" FOR SELECT
  USING (
    app.current_user_id() IS NOT NULL
    AND "status" = 'AVAILABLE'
    AND "organization_id" IN (SELECT organization_id FROM app.spare_part_sellers())
  );

CREATE POLICY files_spare_part_photo ON "files" FOR SELECT
  USING (app.current_user_id() IS NOT NULL AND "id" IN (SELECT app.visible_spare_part_photo_file_ids()));

-- Droits (ADR 0006) : pas de DELETE, le retrait est logique
GRANT SELECT, INSERT, UPDATE ON "spare_parts" TO app_runtime;

-- Permission de publier et gérer ses pièces (propriétaire du service technique ; contrôle du CHR dans le service)
INSERT INTO "permissions" ("code", "description") VALUES
  ('spare_part.manage', 'Publier et gérer les pièces détachées de son service technique')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES ('TECHNICIAN_OWNER', 'spare_part.manage')) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT DO NOTHING;
