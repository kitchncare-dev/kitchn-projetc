-- CreateEnum
CREATE TYPE "price_increase_status" AS ENUM ('PROPOSED', 'ACCEPTED', 'DECLINED');

-- CreateEnum
CREATE TYPE "dispatch_zone" AS ENUM ('A', 'B', 'C');

-- CreateEnum
CREATE TYPE "dispatch_round_outcome" AS ENUM ('ACCEPTED', 'EXPIRED', 'SUPERSEDED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "technician_offer_status" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'TAKEN', 'WITHDRAWN');

-- CreateEnum
CREATE TYPE "assignment_status" AS ENUM ('ACTIVE', 'ENDED');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "service_request_status" ADD VALUE 'ASSIGNED';
ALTER TYPE "service_request_status" ADD VALUE 'NO_TECHNICIAN';

-- AlterTable
ALTER TABLE "service_requests" ADD COLUMN     "price_increase_percent" INTEGER,
ADD COLUMN     "price_increase_proposed_at" TIMESTAMPTZ(6),
ADD COLUMN     "price_increase_responded_at" TIMESTAMPTZ(6),
ADD COLUMN     "price_increase_status" "price_increase_status";

-- AlterTable
ALTER TABLE "technician_profiles" ADD COLUMN     "is_online" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "online_changed_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "dispatch_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version" INTEGER NOT NULL,
    "zone_a_km" INTEGER NOT NULL,
    "zone_b_km" INTEGER NOT NULL,
    "urgent_wave_minutes" INTEGER NOT NULL,
    "normal_wave_minutes" INTEGER NOT NULL,
    "scheduled_wave_minutes" INTEGER NOT NULL,
    "scheduled_cutoff_hours" INTEGER NOT NULL,
    "price_increase_percent" INTEGER NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispatch_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "dispatch_rounds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "zone" "dispatch_zone" NOT NULL,
    "price_increased" BOOLEAN NOT NULL DEFAULT false,
    "travel_fee_cents" INTEGER NOT NULL,
    "offer_count" INTEGER NOT NULL DEFAULT 0,
    "started_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "closed_at" TIMESTAMPTZ(6),
    "outcome" "dispatch_round_outcome",
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "dispatch_rounds_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technician_offers" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "dispatch_round_id" UUID NOT NULL,
    "technician_profile_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "distance_m" INTEGER,
    "travel_fee_cents" INTEGER NOT NULL,
    "status" "technician_offer_status" NOT NULL DEFAULT 'PENDING',
    "notified" BOOLEAN NOT NULL DEFAULT false,
    "responded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "technician_offers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "assignments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "offer_id" UUID NOT NULL,
    "technician_profile_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "technician_user_id" UUID NOT NULL,
    "status" "assignment_status" NOT NULL DEFAULT 'ACTIVE',
    "assigned_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "dispatch_settings_version_key" ON "dispatch_settings"("version");

-- CreateIndex
CREATE INDEX "dispatch_rounds_service_request_id_organization_id_idx" ON "dispatch_rounds"("service_request_id", "organization_id");

-- CreateIndex
CREATE INDEX "dispatch_rounds_organization_id_idx" ON "dispatch_rounds"("organization_id");

-- CreateIndex
CREATE INDEX "dispatch_rounds_ends_at_idx" ON "dispatch_rounds"("ends_at");

-- CreateIndex
CREATE UNIQUE INDEX "dispatch_rounds_service_request_id_number_key" ON "dispatch_rounds"("service_request_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "dispatch_rounds_id_organization_id_key" ON "dispatch_rounds"("id", "organization_id");

-- CreateIndex
CREATE INDEX "technician_offers_service_request_id_organization_id_idx" ON "technician_offers"("service_request_id", "organization_id");

-- CreateIndex
CREATE INDEX "technician_offers_dispatch_round_id_organization_id_idx" ON "technician_offers"("dispatch_round_id", "organization_id");

-- CreateIndex
CREATE INDEX "technician_offers_technician_profile_id_technician_organiza_idx" ON "technician_offers"("technician_profile_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "technician_offers_technician_profile_id_status_idx" ON "technician_offers"("technician_profile_id", "status");

-- CreateIndex
CREATE INDEX "technician_offers_organization_id_idx" ON "technician_offers"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "technician_offers_dispatch_round_id_technician_profile_id_key" ON "technician_offers"("dispatch_round_id", "technician_profile_id");

-- CreateIndex
CREATE UNIQUE INDEX "assignments_offer_id_key" ON "assignments"("offer_id");

-- CreateIndex
CREATE INDEX "assignments_service_request_id_organization_id_idx" ON "assignments"("service_request_id", "organization_id");

-- CreateIndex
CREATE INDEX "assignments_technician_profile_id_technician_organization_i_idx" ON "assignments"("technician_profile_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "assignments_technician_user_id_idx" ON "assignments"("technician_user_id");

-- CreateIndex
CREATE INDEX "assignments_organization_id_idx" ON "assignments"("organization_id");

-- AddForeignKey
ALTER TABLE "dispatch_rounds" ADD CONSTRAINT "dispatch_rounds_service_request_id_organization_id_fkey" FOREIGN KEY ("service_request_id", "organization_id") REFERENCES "service_requests"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_offers" ADD CONSTRAINT "technician_offers_service_request_id_organization_id_fkey" FOREIGN KEY ("service_request_id", "organization_id") REFERENCES "service_requests"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_offers" ADD CONSTRAINT "technician_offers_dispatch_round_id_organization_id_fkey" FOREIGN KEY ("dispatch_round_id", "organization_id") REFERENCES "dispatch_rounds"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_offers" ADD CONSTRAINT "technician_offers_technician_profile_id_technician_organiz_fkey" FOREIGN KEY ("technician_profile_id", "technician_organization_id") REFERENCES "technician_profiles"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_service_request_id_organization_id_fkey" FOREIGN KEY ("service_request_id", "organization_id") REFERENCES "service_requests"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_offer_id_fkey" FOREIGN KEY ("offer_id") REFERENCES "technician_offers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_technician_profile_id_technician_organization__fkey" FOREIGN KEY ("technician_profile_id", "technician_organization_id") REFERENCES "technician_profiles"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "assignments" ADD CONSTRAINT "assignments_technician_user_id_fkey" FOREIGN KEY ("technician_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma)
-- ---------------------------------------------------------------------------

-- Contexte système explicite (ADR 0011) : posé par l'API (RlsPool) pour la diffusion, qui lit et écrit entre
-- l'organisation cliente et les organisations techniciennes. Chaîne vide hors de ce traitement.
CREATE FUNCTION app.current_system() RETURNS text
  LANGUAGE sql STABLE
  AS $$ SELECT COALESCE(current_setting('app.system', true), '') $$;
REVOKE ALL ON FUNCTION app.current_system() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.current_system() TO app_runtime;

-- Une seule vague ouverte par demande ; une seule affectation active par demande (le premier qui accepte)
CREATE UNIQUE INDEX "dispatch_rounds_one_open_per_request"
  ON "dispatch_rounds" ("service_request_id") WHERE "closed_at" IS NULL;
CREATE UNIQUE INDEX "assignments_one_active_per_request"
  ON "assignments" ("service_request_id") WHERE "status" = 'ACTIVE';

ALTER TABLE "service_requests"
  ADD CONSTRAINT "service_requests_price_increase_complete"
    CHECK (("price_increase_status" IS NULL) = ("price_increase_percent" IS NULL)
       AND ("price_increase_status" IS NULL) = ("price_increase_proposed_at" IS NULL)
       AND (("price_increase_responded_at" IS NOT NULL) = ("price_increase_status" IN ('ACCEPTED', 'DECLINED'))
            OR "price_increase_status" IS NULL)),
  ADD CONSTRAINT "service_requests_price_increase_percent"
    CHECK ("price_increase_percent" IS NULL OR "price_increase_percent" BETWEEN 1 AND 100);

ALTER TABLE "dispatch_rounds"
  ADD CONSTRAINT "dispatch_rounds_number_positive" CHECK ("number" >= 1),
  ADD CONSTRAINT "dispatch_rounds_period" CHECK ("ends_at" >= "started_at"),
  ADD CONSTRAINT "dispatch_rounds_closed_iff_outcome" CHECK (("closed_at" IS NULL) = ("outcome" IS NULL)),
  ADD CONSTRAINT "dispatch_rounds_amounts" CHECK ("travel_fee_cents" >= 0 AND "offer_count" >= 0);

ALTER TABLE "technician_offers"
  ADD CONSTRAINT "technician_offers_responded"
    CHECK (("responded_at" IS NOT NULL) = ("status" IN ('ACCEPTED', 'DECLINED'))),
  ADD CONSTRAINT "technician_offers_amounts"
    CHECK ("travel_fee_cents" >= 0 AND ("distance_m" IS NULL OR "distance_m" >= 0));

ALTER TABLE "assignments"
  ADD CONSTRAINT "assignments_ended_iff_ended_at" CHECK (("status" = 'ENDED') = ("ended_at" IS NOT NULL));

ALTER TABLE "dispatch_settings"
  ADD CONSTRAINT "dispatch_settings_version_positive" CHECK ("version" >= 1),
  ADD CONSTRAINT "dispatch_settings_zones" CHECK ("zone_a_km" >= 1 AND "zone_a_km" < "zone_b_km" AND "zone_b_km" <= 200),
  ADD CONSTRAINT "dispatch_settings_waves"
    CHECK ("urgent_wave_minutes" BETWEEN 1 AND 1440 AND "normal_wave_minutes" BETWEEN 1 AND 1440
       AND "scheduled_wave_minutes" BETWEEN 1 AND 10080 AND "scheduled_cutoff_hours" BETWEEN 0 AND 168),
  ADD CONSTRAINT "dispatch_settings_price_increase" CHECK ("price_increase_percent" BETWEEN 1 AND 100);

-- Paramètres de départ (2026-12-04) : zones A <= 10 km, B <= 25 km, C au-delà ; vagues de 10 min (urgente),
-- 40 min (normale), 6 h (planifiée, arrêt 24 h avant le créneau) ; relance urgente à +15 %.
INSERT INTO "dispatch_settings" ("version", "zone_a_km", "zone_b_km", "urgent_wave_minutes", "normal_wave_minutes",
  "scheduled_wave_minutes", "scheduled_cutoff_hours", "price_increase_percent")
VALUES (1, 10, 25, 10, 40, 360, 24, 15);

-- ---------------------------------------------------------------------------
-- Droits de l'API (ADR 0006) : jamais de DELETE ; paramètres en ajout seul
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON "dispatch_rounds", "technician_offers", "assignments" TO app_runtime;
GRANT SELECT, INSERT ON "dispatch_settings" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007, 0011)
-- ---------------------------------------------------------------------------
-- Diffusion : la demande, son historique et les dossiers techniciens sont accessibles au traitement « dispatch »
CREATE POLICY service_requests_dispatch ON "service_requests" FOR ALL
  USING (app.current_system() = 'dispatch') WITH CHECK (app.current_system() = 'dispatch');
CREATE POLICY service_request_status_history_dispatch ON "service_request_status_history" FOR ALL
  USING (app.current_system() = 'dispatch') WITH CHECK (app.current_system() = 'dispatch');
CREATE POLICY technician_profiles_dispatch ON "technician_profiles" FOR SELECT
  USING (app.current_system() = 'dispatch');

-- Vagues : membres de l'organisation cliente (lecture) ; écriture par la diffusion
ALTER TABLE "dispatch_rounds" ENABLE ROW LEVEL SECURITY;
CREATE POLICY dispatch_rounds_member ON "dispatch_rounds" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY dispatch_rounds_dispatch ON "dispatch_rounds" FOR ALL
  USING (app.current_system() = 'dispatch') WITH CHECK (app.current_system() = 'dispatch');

-- Propositions : l'organisation du technicien (lecture) ; jamais l'organisation cliente ; écriture par la diffusion
ALTER TABLE "technician_offers" ENABLE ROW LEVEL SECURITY;
CREATE POLICY technician_offers_technician ON "technician_offers" FOR SELECT
  USING ("technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY technician_offers_dispatch ON "technician_offers" FOR ALL
  USING (app.current_system() = 'dispatch') WITH CHECK (app.current_system() = 'dispatch');

-- Affectations : organisation cliente et organisation du technicien (lecture) ; écriture par la diffusion
ALTER TABLE "assignments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY assignments_member ON "assignments" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY assignments_dispatch ON "assignments" FOR ALL
  USING (app.current_system() = 'dispatch') WITH CHECK (app.current_system() = 'dispatch');

-- ---------------------------------------------------------------------------
-- Permissions (catalogue : docs/architecture/securite.md)
-- ---------------------------------------------------------------------------
INSERT INTO "permissions" ("code", "description") VALUES
  ('offer.read', 'Consulter les demandes proposées au technicien'),
  ('offer.respond', 'Accepter ou décliner une demande proposée'),
  ('admin:dispatch.manage', 'Modifier les paramètres de la diffusion (zones, durée des vagues, hausse de relance)')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
  ('TECHNICIAN_OWNER', 'offer.read'),
  ('TECHNICIAN_OWNER', 'offer.respond'),
  ('TECHNICIAN_MEMBER', 'offer.read'),
  ('TECHNICIAN_MEMBER', 'offer.respond')
) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
