-- CreateEnum
CREATE TYPE "message_hold_status" AS ENUM ('PENDING', 'RELEASED', 'BLOCKED');

-- CreateTable
CREATE TABLE "message_holds" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "author_user_id" UUID NOT NULL,
    "author_side" "message_author_side" NOT NULL,
    "author_first_name" VARCHAR(100) NOT NULL,
    "body" VARCHAR(2000),
    "status" "message_hold_status" NOT NULL DEFAULT 'PENDING',
    "held_until" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "message_holds_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "message_holds_assignment_id_service_request_id_organization_idx" ON "message_holds"("assignment_id", "service_request_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "message_holds_author_user_id_status_idx" ON "message_holds"("author_user_id", "status");

-- CreateIndex
CREATE INDEX "message_holds_status_held_until_idx" ON "message_holds"("status", "held_until");

-- AddForeignKey
ALTER TABLE "message_holds" ADD CONSTRAINT "message_holds_assignment_id_service_request_id_organizatio_fkey" FOREIGN KEY ("assignment_id", "service_request_id", "organization_id", "technician_organization_id") REFERENCES "assignments"("id", "service_request_id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_holds" ADD CONSTRAINT "message_holds_author_user_id_fkey" FOREIGN KEY ("author_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Ajouts manuels (non produits par Prisma) : messages retenus avant l'envoi (F22)
-- ===========================================================================

-- Le texte n'existe que pendant l'attente : ni un message parti ni un numéro bloqué ne reste ici
ALTER TABLE "message_holds"
  ADD CONSTRAINT "message_holds_body_while_pending" CHECK (("status" = 'PENDING') = ("body" IS NOT NULL));

-- Droits (ADR 0006) : créé, puis terminé (mise à jour) ; jamais supprimé.
GRANT SELECT, INSERT, UPDATE ON "message_holds" TO app_runtime;

-- Row-Level Security (ADR 0007) : l'auteur seul, dans son organisation ; l'autre côté ne le voit jamais.
-- Le contexte système « messages » (worker) lit les messages à échéance et peut les terminer.
ALTER TABLE "message_holds" ENABLE ROW LEVEL SECURITY;
CREATE POLICY message_holds_author ON "message_holds" FOR ALL
  USING ("author_user_id" = app.current_user_id())
  WITH CHECK ("author_user_id" = app.current_user_id()
          AND (("author_side" = 'CUSTOMER' AND "organization_id" IN (SELECT app.user_organization_ids()))
            OR ("author_side" = 'TECHNICIAN' AND "technician_organization_id" IN (SELECT app.user_organization_ids()))));
CREATE POLICY message_holds_system_select ON "message_holds" FOR SELECT
  USING (app.current_system() = 'messages');
CREATE POLICY message_holds_system_update ON "message_holds" FOR UPDATE
  USING (app.current_system() = 'messages')
  WITH CHECK (app.current_system() = 'messages');
