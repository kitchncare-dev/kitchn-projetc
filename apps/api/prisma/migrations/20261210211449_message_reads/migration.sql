-- CreateTable
CREATE TABLE "message_reads" (
    "service_request_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "last_read_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "message_reads_pkey" PRIMARY KEY ("service_request_id","user_id")
);

-- CreateIndex
CREATE INDEX "message_reads_user_id_idx" ON "message_reads"("user_id");

-- CreateIndex
CREATE INDEX "message_reads_organization_id_idx" ON "message_reads"("organization_id");

-- AddForeignKey
ALTER TABLE "message_reads" ADD CONSTRAINT "message_reads_service_request_id_fkey" FOREIGN KEY ("service_request_id") REFERENCES "service_requests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_reads" ADD CONSTRAINT "message_reads_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "message_reads" ADD CONSTRAINT "message_reads_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Droits (ADR 0006) : la lecture se pose puis avance (mise à jour), jamais supprimée.
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON "message_reads" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007) : chacun ne voit et n'écrit que sa propre lecture, dans une organisation dont il
-- est membre (cliente pour le restaurateur, celle du technicien pour le technicien).
-- ---------------------------------------------------------------------------
ALTER TABLE "message_reads" ENABLE ROW LEVEL SECURITY;
CREATE POLICY message_reads_own ON "message_reads" FOR ALL
  USING ("user_id" = app.current_user_id()
     AND "organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("user_id" = app.current_user_id()
          AND "organization_id" IN (SELECT app.user_organization_ids()));
