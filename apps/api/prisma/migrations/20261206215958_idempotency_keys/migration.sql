-- CreateTable
CREATE TABLE "idempotency_keys" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "key" VARCHAR(255) NOT NULL,
    "method" VARCHAR(10) NOT NULL,
    "path" VARCHAR(500) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "response_status" INTEGER,
    "response_body" JSONB,
    "locked_until" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "idempotency_keys_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "idempotency_keys_user_id_key_key" ON "idempotency_keys"("user_id", "key");

-- AddForeignKey
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Complété à la main
-- ---------------------------------------------------------------------------
ALTER TABLE "idempotency_keys" ADD CONSTRAINT "idempotency_keys_values_check" CHECK (
    "key" ~ '^[A-Za-z0-9._:-]{1,255}$'
    AND "method" IN ('POST', 'PATCH', 'PUT', 'DELETE')
    AND "path" ~ '^/'
    AND "request_hash" ~ '^[0-9a-f]{64}$'
    AND ("response_status" IS NULL OR "response_status" BETWEEN 200 AND 299)
    AND "expires_at" > "created_at"
  );

-- Droits de l'API (ADR 0006) : pas de DELETE ; une clé expirée ou libérée est réécrite par la tentative suivante.
GRANT SELECT, INSERT, UPDATE ON "idempotency_keys" TO app_runtime;

-- Row-Level Security (ADR 0007) : une clé n'est visible et modifiable que par l'utilisateur qui l'a envoyée.
ALTER TABLE "idempotency_keys" ENABLE ROW LEVEL SECURITY;
CREATE POLICY idempotency_keys_owner ON "idempotency_keys" FOR ALL
  USING ("user_id" = app.current_user_id())
  WITH CHECK ("user_id" = app.current_user_id());
