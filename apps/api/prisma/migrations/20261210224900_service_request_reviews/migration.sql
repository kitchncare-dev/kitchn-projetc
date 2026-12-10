-- CreateTable
CREATE TABLE "service_request_reviews" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "technician_user_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "punctuality_rating" SMALLINT NOT NULL,
    "competence_rating" SMALLINT NOT NULL,
    "comment" VARCHAR(1000),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_request_reviews_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_request_reviews_service_request_id_key" ON "service_request_reviews"("service_request_id");

-- CreateIndex
CREATE UNIQUE INDEX "service_request_reviews_assignment_id_key" ON "service_request_reviews"("assignment_id");

-- CreateIndex
CREATE INDEX "service_request_reviews_organization_id_idx" ON "service_request_reviews"("organization_id");

-- CreateIndex
CREATE INDEX "service_request_reviews_technician_organization_id_idx" ON "service_request_reviews"("technician_organization_id");

-- CreateIndex
CREATE INDEX "service_request_reviews_technician_user_id_created_at_idx" ON "service_request_reviews"("technician_user_id", "created_at");

-- CreateIndex
CREATE INDEX "service_request_reviews_author_user_id_idx" ON "service_request_reviews"("author_user_id");

-- AddForeignKey
ALTER TABLE "service_request_reviews" ADD CONSTRAINT "service_request_reviews_service_request_id_organization_id_fkey" FOREIGN KEY ("service_request_id", "organization_id") REFERENCES "service_requests"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_request_reviews" ADD CONSTRAINT "service_request_reviews_assignment_id_service_request_id_o_fkey" FOREIGN KEY ("assignment_id", "service_request_id", "organization_id", "technician_organization_id") REFERENCES "assignments"("id", "service_request_id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_request_reviews" ADD CONSTRAINT "service_request_reviews_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_request_reviews" ADD CONSTRAINT "service_request_reviews_technician_user_id_fkey" FOREIGN KEY ("technician_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Contraintes, droits, RLS et permission (F23)
-- ---------------------------------------------------------------------------
ALTER TABLE "service_request_reviews"
  ADD CONSTRAINT service_request_reviews_punctuality_check CHECK ("punctuality_rating" BETWEEN 1 AND 5),
  ADD CONSTRAINT service_request_reviews_competence_check CHECK ("competence_rating" BETWEEN 1 AND 5),
  ADD CONSTRAINT service_request_reviews_comment_check CHECK ("comment" IS NULL OR length(btrim("comment")) > 0);

-- Avis jamais modifié ni supprimé
GRANT SELECT, INSERT ON "service_request_reviews" TO app_runtime;

-- Lecture et écriture : organisation cliente seulement (la visibilité par le technicien reste à décider, F23/F26).
-- Écriture : l'utilisateur connecté, pour une affectation clôturée de la demande.
ALTER TABLE "service_request_reviews" ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_request_reviews_member ON "service_request_reviews" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY service_request_reviews_insert ON "service_request_reviews" FOR INSERT
  WITH CHECK ("author_user_id" = app.current_user_id()
          AND "organization_id" IN (SELECT app.user_organization_ids())
          AND "assignment_id" IN (SELECT "id" FROM "assignments" WHERE "status" = 'COMPLETED'));

INSERT INTO "permissions" ("code", "description") VALUES
  ('request.review', 'Noter l''intervention clôturée d''une demande (ponctualité, compétence, commentaire)')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
  ('CUSTOMER_OWNER', 'request.review'),
  ('CUSTOMER_MANAGER', 'request.review'),
  ('CUSTOMER_EMPLOYEE', 'request.review')
) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
