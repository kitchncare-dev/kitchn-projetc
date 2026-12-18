-- CreateTable
CREATE TABLE "contact_messages" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" VARCHAR(120) NOT NULL,
    "email" VARCHAR(254) NOT NULL,
    "subject" VARCHAR(150) NOT NULL,
    "message" VARCHAR(5000) NOT NULL,
    "handled_at" TIMESTAMPTZ(6),
    "handled_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "contact_messages_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "contact_messages_handled_at_created_at_idx" ON "contact_messages"("handled_at", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "contact_messages" ADD CONSTRAINT "contact_messages_handled_by_id_fkey" FOREIGN KEY ("handled_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma)
-- ---------------------------------------------------------------------------

ALTER TABLE "contact_messages" ADD CONSTRAINT "contact_messages_text_not_blank_check"
  CHECK (length(btrim("name")) > 0 AND length(btrim("subject")) > 0 AND length(btrim("message")) > 0);
ALTER TABLE "contact_messages" ADD CONSTRAINT "contact_messages_handled_check"
  CHECK (("handled_at" IS NULL) = ("handled_by_id" IS NULL));

-- Droits de l'API (ADR 0006) : pas de DELETE
GRANT SELECT, INSERT, UPDATE ON "contact_messages" TO app_runtime;

-- Row-Level Security (ADR 0007) : pas d'organisation, mais lecture réservée à l'administration de la plateforme.
-- Écriture : n'importe qui depuis la page publique (sans RETURNING, l'expéditeur ne relit pas son message).
ALTER TABLE "contact_messages" ENABLE ROW LEVEL SECURITY;
CREATE POLICY contact_messages_select ON "contact_messages" FOR SELECT
  USING (app.has_platform_permission('admin:contact.read'));
CREATE POLICY contact_messages_insert ON "contact_messages" FOR INSERT
  WITH CHECK ("handled_at" IS NULL AND "handled_by_id" IS NULL);
CREATE POLICY contact_messages_update ON "contact_messages" FOR UPDATE
  USING (app.has_platform_permission('admin:contact.manage'))
  WITH CHECK (app.has_platform_permission('admin:contact.manage'));

-- Permissions des routes d'administration (catalogue : docs/architecture/routes.md)
INSERT INTO "permissions" ("code", "description") VALUES
  ('admin:contact.read', 'Lire les messages de contact'),
  ('admin:contact.manage', 'Marquer les messages de contact comme traités')
ON CONFLICT ("code") DO NOTHING;
