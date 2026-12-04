-- F15 : diagnostic et devis (R05, R08) : rapport rapide, devis versionné (lignes, créneaux proposés), choix du
-- restaurateur dans un délai (15 min), devis à planifier (48 h), expiration, réouverture.
-- Généré par « prisma migrate dev --create-only », puis complété à la main en fin de fichier.

-- CreateEnum
CREATE TYPE "quote_status" AS ENUM ('SUBMITTED', 'ACCEPTED', 'TO_SCHEDULE', 'SCHEDULED', 'REFUSED', 'EXPIRED', 'REOPENED');

-- CreateEnum
CREATE TYPE "quote_line_kind" AS ENUM ('PART', 'LABOR', 'OTHER');

-- CreateTable
CREATE TABLE "quote_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version" INTEGER NOT NULL,
    "decision_minutes" INTEGER NOT NULL,
    "scheduling_hours" INTEGER NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "diagnostic_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "author_id" UUID NOT NULL,
    "cause_identified" BOOLEAN NOT NULL,
    "findings" VARCHAR(4000) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "diagnostic_reports_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quotes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "technician_user_id" UUID NOT NULL,
    "requested_by" UUID NOT NULL,
    "status" "quote_status" NOT NULL DEFAULT 'SUBMITTED',
    "current_version" INTEGER NOT NULL DEFAULT 1,
    "decision_deadline" TIMESTAMPTZ(6) NOT NULL,
    "scheduling_deadline" TIMESTAMPTZ(6),
    "chosen_slot_id" UUID,
    "travel_fee_included" BOOLEAN,
    "decided_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quotes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_versions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "number" INTEGER NOT NULL,
    "immediate_available" BOOLEAN NOT NULL,
    "note" VARCHAR(2000),
    "currency" CHAR(3) NOT NULL,
    "subtotal_cents" INTEGER NOT NULL,
    "vat_cents" INTEGER NOT NULL,
    "total_cents" INTEGER NOT NULL,
    "travel_fee_cents" INTEGER NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_versions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_lines" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "quote_version_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "kind" "quote_line_kind" NOT NULL,
    "label" VARCHAR(200) NOT NULL,
    "quantity" DECIMAL(10,2) NOT NULL,
    "unit_price_cents" INTEGER NOT NULL,
    "vat_rate_bp" INTEGER NOT NULL,
    "total_cents" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_lines_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_slots" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "quote_version_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "starts_at" TIMESTAMPTZ(6) NOT NULL,
    "ends_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_slots_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "quote_status_history" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "from_status" "quote_status",
    "to_status" "quote_status" NOT NULL,
    "actor_user_id" UUID,
    "reason" VARCHAR(1000),
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_status_history_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quote_settings_version_key" ON "quote_settings"("version");

-- CreateIndex
CREATE UNIQUE INDEX "diagnostic_reports_assignment_id_key" ON "diagnostic_reports"("assignment_id");

-- CreateIndex
CREATE INDEX "diagnostic_reports_service_request_id_organization_id_idx" ON "diagnostic_reports"("service_request_id", "organization_id");

-- CreateIndex
CREATE INDEX "diagnostic_reports_organization_id_idx" ON "diagnostic_reports"("organization_id");

-- CreateIndex
CREATE INDEX "diagnostic_reports_technician_organization_id_idx" ON "diagnostic_reports"("technician_organization_id");

-- CreateIndex
CREATE INDEX "diagnostic_reports_author_id_idx" ON "diagnostic_reports"("author_id");

-- CreateIndex
CREATE UNIQUE INDEX "diagnostic_reports_assignment_id_organization_id_technician_key" ON "diagnostic_reports"("assignment_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_assignment_id_key" ON "quotes"("assignment_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_chosen_slot_id_key" ON "quotes"("chosen_slot_id");

-- CreateIndex
CREATE INDEX "quotes_service_request_id_organization_id_idx" ON "quotes"("service_request_id", "organization_id");

-- CreateIndex
CREATE INDEX "quotes_organization_id_idx" ON "quotes"("organization_id");

-- CreateIndex
CREATE INDEX "quotes_technician_organization_id_idx" ON "quotes"("technician_organization_id");

-- CreateIndex
CREATE INDEX "quotes_technician_user_id_idx" ON "quotes"("technician_user_id");

-- CreateIndex
CREATE INDEX "quotes_requested_by_idx" ON "quotes"("requested_by");

-- CreateIndex
CREATE INDEX "quotes_status_decision_deadline_idx" ON "quotes"("status", "decision_deadline");

-- CreateIndex
CREATE INDEX "quotes_status_scheduling_deadline_idx" ON "quotes"("status", "scheduling_deadline");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_id_organization_id_technician_organization_id_key" ON "quotes"("id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "quotes_assignment_id_organization_id_technician_organizatio_key" ON "quotes"("assignment_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "quote_versions_quote_id_organization_id_technician_organiza_idx" ON "quote_versions"("quote_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "quote_versions_organization_id_idx" ON "quote_versions"("organization_id");

-- CreateIndex
CREATE INDEX "quote_versions_technician_organization_id_idx" ON "quote_versions"("technician_organization_id");

-- CreateIndex
CREATE INDEX "quote_versions_created_by_idx" ON "quote_versions"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "quote_versions_quote_id_number_key" ON "quote_versions"("quote_id", "number");

-- CreateIndex
CREATE UNIQUE INDEX "quote_versions_id_organization_id_technician_organization_i_key" ON "quote_versions"("id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "quote_lines_quote_version_id_organization_id_technician_org_idx" ON "quote_lines"("quote_version_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "quote_lines_organization_id_idx" ON "quote_lines"("organization_id");

-- CreateIndex
CREATE INDEX "quote_lines_technician_organization_id_idx" ON "quote_lines"("technician_organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "quote_lines_quote_version_id_position_key" ON "quote_lines"("quote_version_id", "position");

-- CreateIndex
CREATE INDEX "quote_slots_quote_version_id_organization_id_technician_org_idx" ON "quote_slots"("quote_version_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "quote_slots_organization_id_idx" ON "quote_slots"("organization_id");

-- CreateIndex
CREATE INDEX "quote_slots_technician_organization_id_idx" ON "quote_slots"("technician_organization_id");

-- CreateIndex
CREATE INDEX "quote_status_history_quote_id_occurred_at_idx" ON "quote_status_history"("quote_id", "occurred_at");

-- CreateIndex
CREATE INDEX "quote_status_history_quote_id_organization_id_technician_or_idx" ON "quote_status_history"("quote_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "quote_status_history_organization_id_idx" ON "quote_status_history"("organization_id");

-- CreateIndex
CREATE INDEX "quote_status_history_technician_organization_id_idx" ON "quote_status_history"("technician_organization_id");

-- AddForeignKey
ALTER TABLE "diagnostic_reports" ADD CONSTRAINT "diagnostic_reports_service_request_id_organization_id_fkey" FOREIGN KEY ("service_request_id", "organization_id") REFERENCES "service_requests"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnostic_reports" ADD CONSTRAINT "diagnostic_reports_assignment_id_organization_id_technicia_fkey" FOREIGN KEY ("assignment_id", "organization_id", "technician_organization_id") REFERENCES "assignments"("id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "diagnostic_reports" ADD CONSTRAINT "diagnostic_reports_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_service_request_id_organization_id_fkey" FOREIGN KEY ("service_request_id", "organization_id") REFERENCES "service_requests"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_assignment_id_organization_id_technician_organizati_fkey" FOREIGN KEY ("assignment_id", "organization_id", "technician_organization_id") REFERENCES "assignments"("id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_technician_user_id_fkey" FOREIGN KEY ("technician_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quotes" ADD CONSTRAINT "quotes_chosen_slot_id_fkey" FOREIGN KEY ("chosen_slot_id") REFERENCES "quote_slots"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_versions" ADD CONSTRAINT "quote_versions_quote_id_organization_id_technician_organiz_fkey" FOREIGN KEY ("quote_id", "organization_id", "technician_organization_id") REFERENCES "quotes"("id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_versions" ADD CONSTRAINT "quote_versions_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_lines" ADD CONSTRAINT "quote_lines_quote_version_id_organization_id_technician_or_fkey" FOREIGN KEY ("quote_version_id", "organization_id", "technician_organization_id") REFERENCES "quote_versions"("id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_slots" ADD CONSTRAINT "quote_slots_quote_version_id_organization_id_technician_or_fkey" FOREIGN KEY ("quote_version_id", "organization_id", "technician_organization_id") REFERENCES "quote_versions"("id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_status_history" ADD CONSTRAINT "quote_status_history_quote_id_organization_id_technician_o_fkey" FOREIGN KEY ("quote_id", "organization_id", "technician_organization_id") REFERENCES "quotes"("id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma)
-- ---------------------------------------------------------------------------

ALTER TABLE "quote_settings"
  ADD CONSTRAINT "quote_settings_version_positive" CHECK ("version" >= 1),
  ADD CONSTRAINT "quote_settings_delays"
    CHECK ("decision_minutes" BETWEEN 1 AND 240 AND "scheduling_hours" BETWEEN 1 AND 720);

ALTER TABLE "diagnostic_reports"
  ADD CONSTRAINT "diagnostic_reports_findings_not_blank" CHECK (length(btrim("findings")) > 0);

-- Cohérence du cycle de vie : décision (et facturation du déplacement) connue dès que le devis n'est plus
-- « envoyé » ; intervention immédiate = déplacement compris ; créneau choisi si et seulement si planifié.
ALTER TABLE "quotes"
  ADD CONSTRAINT "quotes_current_version_positive" CHECK ("current_version" >= 1),
  ADD CONSTRAINT "quotes_decision"
    CHECK (("status" = 'SUBMITTED') = ("decided_at" IS NULL)
       AND ("status" = 'SUBMITTED') = ("travel_fee_included" IS NULL)
       AND ("status" <> 'ACCEPTED' OR "travel_fee_included")),
  ADD CONSTRAINT "quotes_scheduling"
    CHECK (("status" = 'SCHEDULED') = ("chosen_slot_id" IS NOT NULL)
       AND ("status" <> 'TO_SCHEDULE' OR "scheduling_deadline" IS NOT NULL));

ALTER TABLE "quote_versions"
  ADD CONSTRAINT "quote_versions_number_positive" CHECK ("number" >= 1),
  ADD CONSTRAINT "quote_versions_currency" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "quote_versions_amounts"
    CHECK ("subtotal_cents" >= 0 AND "vat_cents" >= 0 AND "travel_fee_cents" >= 0
       AND "total_cents" = "subtotal_cents" + "vat_cents"),
  ADD CONSTRAINT "quote_versions_note_not_blank" CHECK ("note" IS NULL OR length(btrim("note")) > 0);

ALTER TABLE "quote_lines"
  ADD CONSTRAINT "quote_lines_position_positive" CHECK ("position" >= 1),
  ADD CONSTRAINT "quote_lines_label_not_blank" CHECK (length(btrim("label")) > 0),
  ADD CONSTRAINT "quote_lines_amounts"
    CHECK ("quantity" > 0 AND "unit_price_cents" >= 0 AND "total_cents" >= 0
       AND "vat_rate_bp" BETWEEN 0 AND 10000);

ALTER TABLE "quote_slots"
  ADD CONSTRAINT "quote_slots_period" CHECK ("ends_at" > "starts_at");

-- Paramètres de départ (R05, 2026-12-04) : 15 min pour choisir, 48 h pour planifier
INSERT INTO "quote_settings" ("version", "decision_minutes", "scheduling_hours") VALUES (1, 15, 48);

-- ---------------------------------------------------------------------------
-- Droits de l'API (ADR 0006) : jamais de DELETE ; contenu des devis, rapports et historique en ajout seul
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON "quotes" TO app_runtime;
GRANT SELECT, INSERT ON "quote_settings", "diagnostic_reports", "quote_versions", "quote_lines", "quote_slots",
  "quote_status_history" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007, 0012) : lecture par l'organisation cliente et l'organisation du technicien ;
-- écriture du contenu par le technicien d'une affectation active de son organisation ; décisions (mise à jour du
-- devis) par l'organisation cliente ; délais écoulés traités dans le contexte système « quotes ».
-- ---------------------------------------------------------------------------
ALTER TABLE "diagnostic_reports" ENABLE ROW LEVEL SECURITY;
CREATE POLICY diagnostic_reports_member ON "diagnostic_reports" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY diagnostic_reports_technician_insert ON "diagnostic_reports" FOR INSERT
  WITH CHECK ("technician_organization_id" IN (SELECT app.user_organization_ids())
          AND "service_request_id" IN (SELECT app.assigned_service_request_ids()));

ALTER TABLE "quotes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY quotes_member ON "quotes" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY quotes_technician_insert ON "quotes" FOR INSERT
  WITH CHECK ("technician_organization_id" IN (SELECT app.user_organization_ids())
          AND "service_request_id" IN (SELECT app.assigned_service_request_ids()));
CREATE POLICY quotes_member_update ON "quotes" FOR UPDATE
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY quotes_system ON "quotes" FOR ALL
  USING (app.current_system() = 'quotes') WITH CHECK (app.current_system() = 'quotes');

ALTER TABLE "quote_versions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY quote_versions_member ON "quote_versions" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY quote_versions_technician_insert ON "quote_versions" FOR INSERT
  WITH CHECK ("technician_organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "quote_lines" ENABLE ROW LEVEL SECURITY;
CREATE POLICY quote_lines_member ON "quote_lines" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY quote_lines_technician_insert ON "quote_lines" FOR INSERT
  WITH CHECK ("technician_organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "quote_slots" ENABLE ROW LEVEL SECURITY;
CREATE POLICY quote_slots_member ON "quote_slots" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY quote_slots_technician_insert ON "quote_slots" FOR INSERT
  WITH CHECK ("technician_organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "quote_status_history" ENABLE ROW LEVEL SECURITY;
CREATE POLICY quote_status_history_member ON "quote_status_history" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY quote_status_history_member_insert ON "quote_status_history" FOR INSERT
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY quote_status_history_system ON "quote_status_history" FOR ALL
  USING (app.current_system() = 'quotes') WITH CHECK (app.current_system() = 'quotes');

-- ---------------------------------------------------------------------------
-- Permissions (catalogue : docs/architecture/securite.md)
-- ---------------------------------------------------------------------------
INSERT INTO "permissions" ("code", "description") VALUES
  ('quote.write', 'Rédiger le rapport de diagnostic et le devis d''une demande affectée'),
  ('quote.approve', 'Choisir pour un devis : intervention immédiate, à planifier, créneau, refus, réouverture'),
  ('admin:quote.manage', 'Modifier les délais des devis (choix du restaurateur, planification)')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
  ('TECHNICIAN_OWNER', 'quote.write'),
  ('TECHNICIAN_MEMBER', 'quote.write'),
  ('CUSTOMER_OWNER', 'quote.approve'),
  ('CUSTOMER_MANAGER', 'quote.approve'),
  ('CUSTOMER_EMPLOYEE', 'quote.approve')
) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
