-- CreateEnum
CREATE TYPE "service_request_urgency" AS ENUM ('URGENT', 'NORMAL', 'SCHEDULED');

-- CreateEnum
CREATE TYPE "service_request_status" AS ENUM ('DRAFT', 'SUBMITTED', 'CANCELLED');

-- CreateTable
CREATE TABLE "service_requests" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "establishment_id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "urgency" "service_request_urgency" NOT NULL,
    "scheduled_for" TIMESTAMPTZ(6),
    "description" VARCHAR(4000) NOT NULL,
    "status" "service_request_status" NOT NULL DEFAULT 'DRAFT',
    "equipment_snapshot" JSONB,
    "establishment_snapshot" JSONB,
    "submitted_at" TIMESTAMPTZ(6),
    "cancelled_at" TIMESTAMPTZ(6),
    "cancelled_by" UUID,
    "cancel_reason" VARCHAR(1000),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_requests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_request_attachments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "archived_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_request_attachments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "service_request_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "from_status" "service_request_status",
    "to_status" "service_request_status" NOT NULL,
    "actor_user_id" UUID,
    "reason" VARCHAR(1000),
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_request_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "service_requests_organization_id_created_at_idx" ON "service_requests"("organization_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "service_requests_establishment_id_organization_id_idx" ON "service_requests"("establishment_id", "organization_id");

-- CreateIndex
CREATE INDEX "service_requests_equipment_id_organization_id_idx" ON "service_requests"("equipment_id", "organization_id");

-- CreateIndex
CREATE INDEX "service_requests_created_by_idx" ON "service_requests"("created_by");

-- CreateIndex
CREATE INDEX "service_requests_cancelled_by_idx" ON "service_requests"("cancelled_by");

-- CreateIndex
CREATE UNIQUE INDEX "service_requests_id_organization_id_key" ON "service_requests"("id", "organization_id");

-- CreateIndex
CREATE INDEX "service_request_attachments_service_request_id_organization_idx" ON "service_request_attachments"("service_request_id", "organization_id");

-- CreateIndex
CREATE INDEX "service_request_attachments_organization_id_idx" ON "service_request_attachments"("organization_id");

-- CreateIndex
CREATE INDEX "service_request_attachments_created_by_idx" ON "service_request_attachments"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "service_request_attachments_file_id_organization_id_key" ON "service_request_attachments"("file_id", "organization_id");

-- CreateIndex
CREATE INDEX "service_request_status_history_service_request_id_occurred__idx" ON "service_request_status_history"("service_request_id", "occurred_at");

-- CreateIndex
CREATE INDEX "service_request_status_history_service_request_id_organizat_idx" ON "service_request_status_history"("service_request_id", "organization_id");

-- CreateIndex
CREATE INDEX "service_request_status_history_organization_id_idx" ON "service_request_status_history"("organization_id");

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_establishment_id_organization_id_fkey" FOREIGN KEY ("establishment_id", "organization_id") REFERENCES "establishments"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_equipment_id_organization_id_fkey" FOREIGN KEY ("equipment_id", "organization_id") REFERENCES "equipment"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_requests" ADD CONSTRAINT "service_requests_cancelled_by_fkey" FOREIGN KEY ("cancelled_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_request_attachments" ADD CONSTRAINT "service_request_attachments_service_request_id_organizatio_fkey" FOREIGN KEY ("service_request_id", "organization_id") REFERENCES "service_requests"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_request_attachments" ADD CONSTRAINT "service_request_attachments_file_id_organization_id_fkey" FOREIGN KEY ("file_id", "organization_id") REFERENCES "files"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_request_attachments" ADD CONSTRAINT "service_request_attachments_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_request_status_history" ADD CONSTRAINT "service_request_status_history_service_request_id_organiza_fkey" FOREIGN KEY ("service_request_id", "organization_id") REFERENCES "service_requests"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma)
-- ---------------------------------------------------------------------------

-- Cohérence d'une demande (F13 A). Les statuts ajoutés par F13 B et F14 viennent tous après l'envoi :
-- « NOT IN ('DRAFT', 'CANCELLED') » les couvre sans changer ces contraintes.
ALTER TABLE "service_requests"
  ADD CONSTRAINT "service_requests_description_not_blank" CHECK (char_length(btrim("description")) > 0),
  -- Planifiée (R04) : date et heure obligatoires ; urgente ou normale : aucune
  ADD CONSTRAINT "service_requests_scheduled_for_iff_scheduled"
    CHECK (("urgency" = 'SCHEDULED') = ("scheduled_for" IS NOT NULL)),
  -- Copies figées présentes exactement quand la demande a été envoyée
  ADD CONSTRAINT "service_requests_snapshots_iff_submitted"
    CHECK (("submitted_at" IS NULL) = ("equipment_snapshot" IS NULL)
       AND ("submitted_at" IS NULL) = ("establishment_snapshot" IS NULL)),
  ADD CONSTRAINT "service_requests_draft_not_submitted"
    CHECK ("status" <> 'DRAFT' OR "submitted_at" IS NULL),
  ADD CONSTRAINT "service_requests_sent_has_submitted_at"
    CHECK ("status" IN ('DRAFT', 'CANCELLED') OR "submitted_at" IS NOT NULL),
  ADD CONSTRAINT "service_requests_cancellation_iff_cancelled"
    CHECK (("status" = 'CANCELLED') = ("cancelled_at" IS NOT NULL)
       AND ("cancelled_at" IS NOT NULL OR ("cancelled_by" IS NULL AND "cancel_reason" IS NULL)));

-- ---------------------------------------------------------------------------
-- Droits de l'API (ADR 0006) : jamais de DELETE ; historique des statuts en ajout seul
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON "service_requests", "service_request_attachments" TO app_runtime;
GRANT SELECT, INSERT ON "service_request_status_history" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007) : périmètre de l'organisation cliente. Les établissements attribués et les
-- permissions restent contrôlés par l'API. F14 ajoutera la lecture par le technicien affecté.
-- ---------------------------------------------------------------------------
ALTER TABLE "service_requests" ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_requests_member ON "service_requests" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "service_request_attachments" ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_request_attachments_member ON "service_request_attachments" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "service_request_status_history" ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_request_status_history_member ON "service_request_status_history" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

-- ---------------------------------------------------------------------------
-- Permissions (catalogue : docs/architecture/securite.md). Décision du propriétaire (2026-12-04) : les trois
-- rôles clients créent, suivent et annulent les demandes des établissements auxquels ils ont accès.
-- ---------------------------------------------------------------------------
INSERT INTO "permissions" ("code", "description") VALUES
  ('request.create', 'Créer, modifier et envoyer des demandes d''intervention pour les établissements accessibles'),
  ('request.read', 'Consulter les demandes d''intervention des établissements accessibles'),
  ('request.cancel', 'Annuler une demande d''intervention')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
  ('CUSTOMER_OWNER', 'request.create'),
  ('CUSTOMER_OWNER', 'request.read'),
  ('CUSTOMER_OWNER', 'request.cancel'),
  ('CUSTOMER_MANAGER', 'request.create'),
  ('CUSTOMER_MANAGER', 'request.read'),
  ('CUSTOMER_MANAGER', 'request.cancel'),
  ('CUSTOMER_EMPLOYEE', 'request.create'),
  ('CUSTOMER_EMPLOYEE', 'request.read'),
  ('CUSTOMER_EMPLOYEE', 'request.cancel')
) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- Une seule demande en cours par équipement (décision du propriétaire, 2026-12-04) : brouillon compris.
-- Seule l'annulation libère l'équipement ; F16 ajoutera ici les statuts de clôture (index à recréer).
CREATE UNIQUE INDEX "service_requests_one_open_per_equipment"
  ON "service_requests" ("equipment_id") WHERE "status" NOT IN ('CANCELLED');
