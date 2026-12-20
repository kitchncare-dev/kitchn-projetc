-- CreateEnum
CREATE TYPE "outbound_email_status" AS ENUM ('PENDING', 'SENT', 'FAILED');

-- CreateTable
CREATE TABLE "outbound_emails" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "category" VARCHAR(64) NOT NULL,
    "payload" TEXT,
    "status" "outbound_email_status" NOT NULL DEFAULT 'PENDING',
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "next_attempt_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "sent_at" TIMESTAMPTZ(6),
    "last_error" VARCHAR(300),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "outbound_emails_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "outbound_emails_status_next_attempt_at_idx" ON "outbound_emails"("status", "next_attempt_at");

-- ---------------------------------------------------------------------------
-- Complété à la main (ADR 0024, couche 1c)
-- Table technique, sans organisation : pas de RLS (lue seulement par le worker et le balayage).
-- Droits de l'API (ADR 0006) : pas de DELETE ; le contenu (chiffré) est effacé par UPDATE dès l'envoi
-- ou l'échec définitif. Le contrôle ci-dessous garantit qu'aucun contenu ne reste sur un e-mail terminé.
-- ---------------------------------------------------------------------------
ALTER TABLE "outbound_emails"
  ADD CONSTRAINT "outbound_emails_attempts_check" CHECK ("attempts" >= 0),
  ADD CONSTRAINT "outbound_emails_payload_cleared_check" CHECK ("status" = 'PENDING' OR "payload" IS NULL),
  ADD CONSTRAINT "outbound_emails_sent_at_check" CHECK (("status" = 'SENT') = ("sent_at" IS NOT NULL));

GRANT SELECT, INSERT, UPDATE ON "outbound_emails" TO app_runtime;

-- Purge des e-mails terminés depuis plus de 7 jours (déjà sans contenu). Même principe que
-- purge_deleted_notifications : app_runtime n'a pas DELETE, l'effacement passe par cette fonction.
CREATE FUNCTION app.purge_outbound_emails() RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    WITH purged AS (
      DELETE FROM app.outbound_emails
      WHERE status <> 'PENDING' AND updated_at < now() - interval '7 days'
      RETURNING 1
    )
    SELECT count(*)::integer FROM purged
  $$;
REVOKE ALL ON FUNCTION app.purge_outbound_emails() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.purge_outbound_emails() TO app_runtime;
