-- F22 : messagerie liée à une demande, entre l'organisation cliente et celle du technicien affecté.
-- Généré par « prisma migrate dev --create-only », puis complété à la main en fin de fichier.
-- La contrainte unique ajoutée sur assignments (id, service_request_id, organization_id,
-- technician_organization_id) ne peut pas échouer : id est déjà unique.
-- CreateEnum
CREATE TYPE "message_author_side" AS ENUM ('CUSTOMER', 'TECHNICIAN');

-- CreateTable
CREATE TABLE "service_request_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "author_side" "message_author_side" NOT NULL,
    "author_first_name" VARCHAR(100) NOT NULL,
    "body" VARCHAR(2000),
    "file_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "service_request_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "service_request_messages_file_id_key" ON "service_request_messages"("file_id");

-- CreateIndex
CREATE INDEX "service_request_messages_service_request_id_organization_id_idx" ON "service_request_messages"("service_request_id", "organization_id", "created_at");

-- CreateIndex
CREATE INDEX "service_request_messages_assignment_id_organization_id_tech_idx" ON "service_request_messages"("assignment_id", "organization_id", "technician_organization_id", "created_at");

-- CreateIndex
CREATE INDEX "service_request_messages_organization_id_idx" ON "service_request_messages"("organization_id");

-- CreateIndex
CREATE INDEX "service_request_messages_technician_organization_id_idx" ON "service_request_messages"("technician_organization_id");

-- CreateIndex
CREATE INDEX "service_request_messages_author_user_id_idx" ON "service_request_messages"("author_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "assignments_id_service_request_id_organization_id_technicia_key" ON "assignments"("id", "service_request_id", "organization_id", "technician_organization_id");

-- AddForeignKey
ALTER TABLE "service_request_messages" ADD CONSTRAINT "service_request_messages_service_request_id_organization_i_fkey" FOREIGN KEY ("service_request_id", "organization_id") REFERENCES "service_requests"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_request_messages" ADD CONSTRAINT "service_request_messages_assignment_id_service_request_id__fkey" FOREIGN KEY ("assignment_id", "service_request_id", "organization_id", "technician_organization_id") REFERENCES "assignments"("id", "service_request_id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_request_messages" ADD CONSTRAINT "service_request_messages_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "service_request_messages" ADD CONSTRAINT "service_request_messages_file_id_fkey" FOREIGN KEY ("file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Ajouts manuels (non produits par Prisma) : F22
-- ===========================================================================

-- Un message porte un texte, une photo, ou les deux ; le texte n'est jamais vide
ALTER TABLE "service_request_messages"
  ADD CONSTRAINT "service_request_messages_content" CHECK ("body" IS NOT NULL OR "file_id" IS NOT NULL),
  ADD CONSTRAINT "service_request_messages_body_not_blank" CHECK ("body" IS NULL OR length(btrim("body")) > 0),
  ADD CONSTRAINT "service_request_messages_author_first_name_not_blank" CHECK (length(btrim("author_first_name")) > 0);

-- ---------------------------------------------------------------------------
-- Droits de l'API (ADR 0006) : un message n'est jamais modifié ni supprimé (trace pour les litiges, F24)
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT ON "service_request_messages" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007)
-- ---------------------------------------------------------------------------
-- Lecture : organisation cliente (tous les messages de la demande) et organisation du technicien (messages de ses
-- affectations, même terminées). Écriture : l'utilisateur connecté, pour son côté, tant que l'affectation est active.
ALTER TABLE "service_request_messages" ENABLE ROW LEVEL SECURITY;
CREATE POLICY service_request_messages_member ON "service_request_messages" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY service_request_messages_insert ON "service_request_messages" FOR INSERT
  WITH CHECK ("author_user_id" = app.current_user_id()
          AND "assignment_id" IN (SELECT "id" FROM "assignments" WHERE "status" = 'ACTIVE')
          AND (("author_side" = 'CUSTOMER' AND "organization_id" IN (SELECT app.user_organization_ids()))
            OR ("author_side" = 'TECHNICIAN' AND "technician_organization_id" IN (SELECT app.user_organization_ids()))));

-- Photos (fichiers de l'organisation de l'auteur) lues par l'autre organisation de la conversation.
-- L'analyse antivirus prévue par l'ADR 0008 avant ce partage entre organisations reste à faire.
CREATE FUNCTION app.message_file_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT file_id FROM app.service_request_messages
    WHERE file_id IS NOT NULL
      AND (organization_id IN (SELECT app.user_organization_ids())
        OR technician_organization_id IN (SELECT app.user_organization_ids()))
  $$;
REVOKE ALL ON FUNCTION app.message_file_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.message_file_ids() TO app_runtime;
CREATE POLICY files_message_member ON "files" FOR SELECT
  USING ("id" IN (SELECT app.message_file_ids()));

-- ---------------------------------------------------------------------------
-- Permissions (catalogue : docs/architecture/securite.md)
-- ---------------------------------------------------------------------------
-- La lecture suit celle de la demande (request.read) ou de l'affectation (assignment.read).
INSERT INTO "permissions" ("code", "description") VALUES
  ('message.send', 'Écrire dans la conversation d''une demande affectée (texte et photos)')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
  ('TECHNICIAN_OWNER', 'message.send'),
  ('TECHNICIAN_MEMBER', 'message.send'),
  ('CUSTOMER_OWNER', 'message.send'),
  ('CUSTOMER_MANAGER', 'message.send'),
  ('CUSTOMER_EMPLOYEE', 'message.send')
) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
