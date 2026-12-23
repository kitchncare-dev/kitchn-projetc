/*
  Warnings:

  - A unique constraint covering the columns `[organization_id,external_ref]` on the table `spare_parts` will be added. If there are existing duplicate values, this will fail.

*/
-- AlterTable
ALTER TABLE "spare_parts" ADD COLUMN     "external_ref" VARCHAR(100);

-- CreateTable
CREATE TABLE "spare_part_integrations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "address_line1" VARCHAR(200) NOT NULL,
    "postal_code" VARCHAR(20) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "department_code" VARCHAR(3) NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "contact_name" VARCHAR(200) NOT NULL,
    "contact_phone" VARCHAR(30) NOT NULL,
    "default_condition" "spare_part_condition" NOT NULL DEFAULT 'NEW',
    "token_hash" CHAR(64),
    "token_hint" VARCHAR(8),
    "token_created_by" UUID,
    "token_created_at" TIMESTAMPTZ(6),
    "token_last_used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "spare_part_integrations_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "spare_part_integrations_organization_id_key" ON "spare_part_integrations"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "spare_part_integrations_token_hash_key" ON "spare_part_integrations"("token_hash");

-- CreateIndex
CREATE INDEX "spare_part_integrations_token_created_by_idx" ON "spare_part_integrations"("token_created_by");

-- CreateIndex
CREATE UNIQUE INDEX "spare_parts_organization_id_external_ref_key" ON "spare_parts"("organization_id", "external_ref");

-- AddForeignKey
ALTER TABLE "spare_part_integrations" ADD CONSTRAINT "spare_part_integrations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "spare_part_integrations" ADD CONSTRAINT "spare_part_integrations_token_created_by_fkey" FOREIGN KEY ("token_created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma) : import et synchronisation des pièces (F31, R28, décisions du
-- propriétaire du 2026-12-23 : un import ne retire jamais une pièce ; il ne met à jour que la quantité et le prix
-- d'une pièce déjà présente).
-- ---------------------------------------------------------------------------------------------------------------

-- Quantité 0 permise : la pièce reste dans « Mes pièces » mais n'est plus visible des autres (épuisée).
ALTER TABLE "spare_parts" DROP CONSTRAINT "spare_parts_values_check";
ALTER TABLE "spare_parts" ADD CONSTRAINT "spare_parts_values_check" CHECK (
  length(btrim("name")) > 0
  AND "quantity" BETWEEN 0 AND 100000
  AND ("price_cents" IS NULL OR "price_cents" BETWEEN 0 AND 100000000)
  AND length(btrim("contact_name")) > 0
  AND length(btrim("contact_phone")) > 0
  AND length(btrim("address_line1")) > 0
  AND length(btrim("city")) > 0
  AND ("external_ref" IS NULL OR length(btrim("external_ref")) > 0)
);

-- Seules les pièces en stock sont publiées (et leurs photos)
DROP POLICY spare_parts_published ON "spare_parts";
CREATE POLICY spare_parts_published ON "spare_parts" FOR SELECT
  USING (
    app.current_user_id() IS NOT NULL
    AND "status" = 'AVAILABLE'
    AND "quantity" > 0
    AND "organization_id" IN (SELECT organization_id FROM app.spare_part_sellers())
  );

CREATE OR REPLACE FUNCTION app.visible_spare_part_photo_file_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT s.photo_file_id FROM app.spare_parts s
    WHERE s.photo_file_id IS NOT NULL AND s.status = 'AVAILABLE' AND s.quantity > 0
      AND s.organization_id IN (SELECT organization_id FROM app.spare_part_sellers())
  $$;

-- Réglages d'import : valeurs non vides, position complète ou absente, jeton cohérent (empreinte hexadécimale)
ALTER TABLE "spare_part_integrations" ADD CONSTRAINT "spare_part_integrations_values_check" CHECK (
  length(btrim("address_line1")) > 0
  AND length(btrim("city")) > 0
  AND length(btrim("contact_name")) > 0
  AND length(btrim("contact_phone")) > 0
  AND ("latitude" IS NULL) = ("longitude" IS NULL)
  AND ("latitude" IS NULL OR ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180))
);
ALTER TABLE "spare_part_integrations" ADD CONSTRAINT "spare_part_integrations_token_check" CHECK (
  ("token_hash" IS NULL) = ("token_hint" IS NULL)
  AND ("token_hash" IS NULL) = ("token_created_by" IS NULL)
  AND ("token_hash" IS NULL) = ("token_created_at" IS NULL)
  AND ("token_hash" IS NULL OR "token_hash" ~ '^[0-9a-f]{64}$')
);

-- Jeton de synchronisation : avant toute authentification, la RLS masque la ligne ; cette fonction la retrouve par
-- l'empreinte, note la dernière utilisation et renvoie l'organisation et le compte qui a créé le jeton, seulement si
-- ce compte est actif. Les droits du compte dans l'organisation sont ensuite revérifiés par l'API à chaque appel.
CREATE FUNCTION app.spare_part_integration_by_token(p_token_hash text)
  RETURNS TABLE (organization_id uuid, user_id uuid)
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    UPDATE app.spare_part_integrations i
    SET token_last_used_at = now()
    FROM app.users u
    WHERE i.token_hash = p_token_hash
      AND u.id = i.token_created_by
      AND u.status = 'ACTIVE'
    RETURNING i.organization_id, i.token_created_by
  $$;

REVOKE ALL ON FUNCTION app.spare_part_integration_by_token(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.spare_part_integration_by_token(text) TO app_runtime;

-- Isolation (ADR 0007) : seuls les membres de l'organisation lisent et modifient ses réglages
ALTER TABLE "spare_part_integrations" ENABLE ROW LEVEL SECURITY;
CREATE POLICY spare_part_integrations_member ON "spare_part_integrations" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

-- Droits (ADR 0006) : pas de DELETE, la révocation du jeton efface son empreinte
GRANT SELECT, INSERT, UPDATE ON "spare_part_integrations" TO app_runtime;
