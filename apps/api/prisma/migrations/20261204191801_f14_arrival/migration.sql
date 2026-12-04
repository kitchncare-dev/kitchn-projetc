-- F14 (suite) : départ et arrivée du technicien sur place (R05), lecture de la demande par le technicien affecté.
-- Généré par « prisma migrate dev --create-only », puis complété à la main en fin de fichier.
-- L'index unique (id, organization_id, technician_organization_id) d'assignments ne peut pas échouer (id est
-- unique) : il sert aux clés étrangères des tables rattachées à une affectation (positions, F15 : rapport, devis),
-- qui garantissent ainsi les deux organisations sur lesquelles reposent leurs politiques RLS.

-- AlterEnum
ALTER TYPE "service_request_status" ADD VALUE 'IN_PROGRESS';

-- AlterTable
ALTER TABLE "assignments" ADD COLUMN     "arrival_accuracy_m" INTEGER,
ADD COLUMN     "arrival_confirmed_at" TIMESTAMPTZ(6),
ADD COLUMN     "arrival_distance_m" INTEGER,
ADD COLUMN     "arrived_at" TIMESTAMPTZ(6),
ADD COLUMN     "on_site_since" TIMESTAMPTZ(6),
ADD COLUMN     "travel_started_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "dispatch_settings" ADD COLUMN     "arrival_minutes" INTEGER NOT NULL DEFAULT 10,
ADD COLUMN     "arrival_radius_m" INTEGER NOT NULL DEFAULT 200;

-- CreateTable
CREATE TABLE "assignment_positions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "accuracy_m" INTEGER,
    "distance_m" INTEGER NOT NULL,
    "within_radius" BOOLEAN NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_positions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "assignment_positions_assignment_id_created_at_idx" ON "assignment_positions"("assignment_id", "created_at");

-- CreateIndex
CREATE INDEX "assignment_positions_assignment_id_organization_id_technici_idx" ON "assignment_positions"("assignment_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "assignment_positions_organization_id_idx" ON "assignment_positions"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "assignments_id_organization_id_technician_organization_id_key" ON "assignments"("id", "organization_id", "technician_organization_id");

-- AddForeignKey
ALTER TABLE "assignment_positions" ADD CONSTRAINT "assignment_positions_assignment_id_organization_id_technic_fkey" FOREIGN KEY ("assignment_id", "organization_id", "technician_organization_id") REFERENCES "assignments"("id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma)
-- ---------------------------------------------------------------------------

ALTER TABLE "dispatch_settings"
  ADD CONSTRAINT "dispatch_settings_arrival"
    CHECK ("arrival_radius_m" BETWEEN 50 AND 2000 AND "arrival_minutes" BETWEEN 1 AND 120);

-- Arrivée : les quatre champs ensemble ; la confirmation suit le début de la présence
ALTER TABLE "assignments"
  ADD CONSTRAINT "assignments_arrival"
    CHECK (("arrived_at" IS NULL) = ("arrival_confirmed_at" IS NULL)
       AND ("arrived_at" IS NULL) = ("arrival_distance_m" IS NULL)
       AND ("arrival_accuracy_m" IS NULL OR "arrived_at" IS NOT NULL)
       AND ("arrival_confirmed_at" IS NULL OR "arrival_confirmed_at" >= "arrived_at")),
  ADD CONSTRAINT "assignments_arrival_amounts"
    CHECK (("arrival_distance_m" IS NULL OR "arrival_distance_m" >= 0)
       AND ("arrival_accuracy_m" IS NULL OR "arrival_accuracy_m" >= 0));

ALTER TABLE "assignment_positions"
  ADD CONSTRAINT "assignment_positions_coordinates"
    CHECK ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180),
  ADD CONSTRAINT "assignment_positions_amounts"
    CHECK ("distance_m" >= 0 AND ("accuracy_m" IS NULL OR "accuracy_m" >= 0));

-- Droits de l'API (ADR 0006) : positions en ajout seul
GRANT SELECT, INSERT ON "assignment_positions" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007, 0011)
-- ---------------------------------------------------------------------------
-- Positions : écrites et lues par la diffusion seulement (preuve de l'arrivée)
ALTER TABLE "assignment_positions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY assignment_positions_dispatch ON "assignment_positions" FOR ALL
  USING (app.current_system() = 'dispatch') WITH CHECK (app.current_system() = 'dispatch');

-- Demandes affectées à l'une des organisations de l'utilisateur (technicien affecté et sa société) : lecture
-- transversale réservée aux politiques, SECURITY DEFINER pour ne pas dépendre des politiques d'assignments.
CREATE FUNCTION app.assigned_service_request_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT service_request_id FROM app.assignments
    WHERE status = 'ACTIVE' AND technician_organization_id IN (SELECT app.user_organization_ids())
  $$;
REVOKE ALL ON FUNCTION app.assigned_service_request_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.assigned_service_request_ids() TO app_runtime;

-- Fichiers joints (non retirés) aux demandes affectées
CREATE FUNCTION app.assigned_service_request_file_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT file_id FROM app.service_request_attachments
    WHERE archived_at IS NULL AND service_request_id IN (SELECT app.assigned_service_request_ids())
  $$;
REVOKE ALL ON FUNCTION app.assigned_service_request_file_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.assigned_service_request_file_ids() TO app_runtime;

-- Le technicien affecté lit la demande, son historique, ses pièces jointes et leurs fichiers (jamais d'écriture)
CREATE POLICY service_requests_assigned_technician ON "service_requests" FOR SELECT
  USING ("id" IN (SELECT app.assigned_service_request_ids()));
CREATE POLICY service_request_status_history_assigned_technician ON "service_request_status_history" FOR SELECT
  USING ("service_request_id" IN (SELECT app.assigned_service_request_ids()));
CREATE POLICY service_request_attachments_assigned_technician ON "service_request_attachments" FOR SELECT
  USING ("archived_at" IS NULL AND "service_request_id" IN (SELECT app.assigned_service_request_ids()));
CREATE POLICY files_assigned_technician ON "files" FOR SELECT
  USING ("id" IN (SELECT app.assigned_service_request_file_ids()));

-- ---------------------------------------------------------------------------
-- Permissions (catalogue : docs/architecture/securite.md)
-- ---------------------------------------------------------------------------
INSERT INTO "permissions" ("code", "description") VALUES
  ('assignment.read', 'Consulter les demandes affectées (adresse, contact, pièces jointes, avancement)'),
  ('assignment.update', 'Indiquer son départ et valider son arrivée sur place (géolocalisation)')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
  ('TECHNICIAN_OWNER', 'assignment.read'),
  ('TECHNICIAN_OWNER', 'assignment.update'),
  ('TECHNICIAN_MEMBER', 'assignment.read'),
  ('TECHNICIAN_MEMBER', 'assignment.update')
) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
