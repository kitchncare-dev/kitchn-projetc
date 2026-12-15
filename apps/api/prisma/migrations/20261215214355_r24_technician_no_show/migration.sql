-- CreateEnum
CREATE TYPE "assignment_end_reason" AS ENUM ('WITHDRAWN', 'NO_SHOW', 'CUSTOMER_CANCELLED');

-- AlterTable
ALTER TABLE "assignments" ADD COLUMN     "end_reason" "assignment_end_reason",
ADD COLUMN     "expected_arrival_at" TIMESTAMPTZ(6),
ADD COLUMN     "late_check_at" TIMESTAMPTZ(6),
ADD COLUMN     "late_check_distance_m" INTEGER,
ADD COLUMN     "late_since" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "dispatch_settings" ADD COLUMN     "arrival_margin_minutes" INTEGER NOT NULL DEFAULT 15,
ADD COLUMN     "arrival_margin_percent" INTEGER NOT NULL DEFAULT 50,
ADD COLUMN     "late_reply_minutes" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "travel_detour_percent" INTEGER NOT NULL DEFAULT 130,
ADD COLUMN     "travel_speed_kmh" INTEGER NOT NULL DEFAULT 40;

-- AlterTable
ALTER TABLE "service_requests" ADD COLUMN     "search_start_zone" "dispatch_zone";

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma) : R24, technicien qui ne se présente pas (2026-12-15)
-- ---------------------------------------------------------------------------
-- Raison de fin réservée aux affectations terminées par un désistement ou une annulation
ALTER TABLE "assignments"
  ADD CONSTRAINT "assignments_end_reason_ended" CHECK ("end_reason" IS NULL OR "status" = 'ENDED'),
  ADD CONSTRAINT "assignments_late_check_distance" CHECK ("late_check_distance_m" IS NULL OR "late_check_distance_m" >= 0),
  ADD CONSTRAINT "assignments_late_check_after_expected"
    CHECK ("late_check_at" IS NULL OR "late_since" IS NOT NULL),
  ADD CONSTRAINT "assignments_late_since_after_expected"
    CHECK ("late_since" IS NULL OR "expected_arrival_at" IS NOT NULL);

ALTER TABLE "dispatch_settings"
  ADD CONSTRAINT "dispatch_settings_travel_estimate"
    CHECK ("travel_speed_kmh" BETWEEN 5 AND 130 AND "travel_detour_percent" BETWEEN 100 AND 300),
  ADD CONSTRAINT "dispatch_settings_arrival_margin"
    CHECK ("arrival_margin_minutes" BETWEEN 0 AND 240 AND "arrival_margin_percent" BETWEEN 0 AND 300
       AND "late_reply_minutes" BETWEEN 1 AND 120);

-- Passage périodique (chaque minute) : affectations en route dont l'arrivée prévue est dépassée
CREATE INDEX "assignments_expected_arrival_watch" ON "assignments" ("expected_arrival_at")
  WHERE "status" = 'ACTIVE' AND "arrival_confirmed_at" IS NULL AND "expected_arrival_at" IS NOT NULL;
