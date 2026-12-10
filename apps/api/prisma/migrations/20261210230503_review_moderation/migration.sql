-- CreateEnum
CREATE TYPE "review_report_resolution" AS ENUM ('KEPT', 'COMMENT_HIDDEN');

-- AlterTable
ALTER TABLE "service_request_reviews" ADD COLUMN     "comment_hidden_at" TIMESTAMPTZ(6);

-- CreateTable
CREATE TABLE "review_reports" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "review_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "reporter_user_id" UUID NOT NULL,
    "reason" VARCHAR(1000),
    "resolution" "review_report_resolution",
    "resolved_at" TIMESTAMPTZ(6),
    "resolved_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "review_reports_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "review_reports_review_id_key" ON "review_reports"("review_id");

-- CreateIndex
CREATE INDEX "review_reports_resolved_at_created_at_idx" ON "review_reports"("resolved_at", "created_at");

-- CreateIndex
CREATE INDEX "review_reports_technician_organization_id_idx" ON "review_reports"("technician_organization_id");

-- CreateIndex
CREATE INDEX "review_reports_reporter_user_id_idx" ON "review_reports"("reporter_user_id");

-- CreateIndex
CREATE INDEX "review_reports_resolved_by_idx" ON "review_reports"("resolved_by");

-- AddForeignKey
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_review_id_fkey" FOREIGN KEY ("review_id") REFERENCES "service_request_reviews"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_reporter_user_id_fkey" FOREIGN KEY ("reporter_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "review_reports" ADD CONSTRAINT "review_reports_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Avis (F23), décisions du propriétaire du 2026-12-10 (R26) : le technicien lit ses avis en détail ; seul le
-- créateur de la demande note, dans la semaine qui suit la clôture ; le technicien peut signaler un avis
-- injurieux, l'administration conserve l'avis ou masque son commentaire.
-- ---------------------------------------------------------------------------

-- Lecture par l'organisation du technicien noté
CREATE POLICY service_request_reviews_technician ON "service_request_reviews" FOR SELECT
  USING ("technician_organization_id" IN (SELECT app.user_organization_ids()));

-- Écriture : le créateur de la demande, dans les 7 jours qui suivent la clôture
DROP POLICY service_request_reviews_insert ON "service_request_reviews";
CREATE POLICY service_request_reviews_insert ON "service_request_reviews" FOR INSERT
  WITH CHECK ("author_user_id" = app.current_user_id()
          AND "organization_id" IN (SELECT app.user_organization_ids())
          AND "author_user_id" = (SELECT sr."created_by" FROM "service_requests" sr WHERE sr."id" = "service_request_id")
          AND "assignment_id" IN (SELECT "id" FROM "assignments"
                                  WHERE "status" = 'COMPLETED' AND "ended_at" > now() - interval '7 days'));

-- Modération : l'administration lit les avis signalés et peut seulement masquer le commentaire
GRANT UPDATE ("comment_hidden_at") ON "service_request_reviews" TO app_runtime;
CREATE POLICY service_request_reviews_admin_select ON "service_request_reviews" FOR SELECT
  USING (app.has_platform_permission('admin:review.moderate'));
CREATE POLICY service_request_reviews_admin_update ON "service_request_reviews" FOR UPDATE
  USING (app.has_platform_permission('admin:review.moderate'))
  WITH CHECK (app.has_platform_permission('admin:review.moderate'));

-- Signalements : jamais supprimés ; seule l'administration les traite
ALTER TABLE "review_reports"
  ADD CONSTRAINT review_reports_reason_check CHECK ("reason" IS NULL OR length(btrim("reason")) > 0),
  ADD CONSTRAINT review_reports_resolution_check
    CHECK (("resolution" IS NULL) = ("resolved_at" IS NULL) AND ("resolved_at" IS NULL) = ("resolved_by" IS NULL));
GRANT SELECT, INSERT ON "review_reports" TO app_runtime;
GRANT UPDATE ("resolution", "resolved_at", "resolved_by") ON "review_reports" TO app_runtime;
ALTER TABLE "review_reports" ENABLE ROW LEVEL SECURITY;
CREATE POLICY review_reports_technician ON "review_reports" FOR SELECT
  USING ("technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY review_reports_insert ON "review_reports" FOR INSERT
  WITH CHECK ("reporter_user_id" = app.current_user_id()
          AND "technician_organization_id" IN (SELECT app.user_organization_ids())
          AND "review_id" IN (SELECT "id" FROM "service_request_reviews"
                              WHERE "technician_organization_id" IN (SELECT app.user_organization_ids())));
CREATE POLICY review_reports_admin_select ON "review_reports" FOR SELECT
  USING (app.has_platform_permission('admin:review.moderate'));
CREATE POLICY review_reports_admin_update ON "review_reports" FOR UPDATE
  USING (app.has_platform_permission('admin:review.moderate'))
  WITH CHECK (app.has_platform_permission('admin:review.moderate'));

INSERT INTO "permissions" ("code", "description") VALUES
  ('admin:review.moderate', 'Traiter les signalements d''avis : conserver l''avis ou masquer son commentaire')
ON CONFLICT ("code") DO NOTHING;
