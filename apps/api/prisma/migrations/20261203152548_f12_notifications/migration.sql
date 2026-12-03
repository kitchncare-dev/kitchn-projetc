-- F12 : centre de notifications et vérification de l'adresse e-mail (docs/fonctionnalites/F12-notifications.md).
-- Généré par « prisma migrate dev --create-only », puis complété à la main (à la fin) : contraintes CHECK,
-- droits, RLS, fonction de lecture des échéances des justificatifs (alertes quotidiennes, R20).

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "type" VARCHAR(100) NOT NULL,
    "title" VARCHAR(200) NOT NULL,
    "body" VARCHAR(2000) NOT NULL,
    "link" VARCHAR(500),
    "data" JSONB,
    "dedupe_key" VARCHAR(200),
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "email_verification_tokens" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "email" CITEXT NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "email_verification_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "notifications_user_id_created_at_idx" ON "notifications"("user_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "notifications_user_id_dedupe_key_key" ON "notifications"("user_id", "dedupe_key");

-- CreateIndex
CREATE UNIQUE INDEX "email_verification_tokens_token_hash_key" ON "email_verification_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "email_verification_tokens_user_id_idx" ON "email_verification_tokens"("user_id");

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "email_verification_tokens" ADD CONSTRAINT "email_verification_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Ajouts manuels (non produits par Prisma) : F12
-- ===========================================================================

ALTER TABLE "notifications" ADD CONSTRAINT "notifications_texts_check"
  CHECK (
    "type" ~ '^[a-z][a-z0-9_]*\.[a-z][a-z0-9_]*$'
    AND length(btrim("title")) > 0 AND length(btrim("body")) > 0
    AND ("link" IS NULL OR "link" ~ '^/')
    AND ("dedupe_key" IS NULL OR length(btrim("dedupe_key")) > 0)
  );

-- Droits de l'API (ADR 0006) : pas de DELETE (une notification se marque lue, un jeton se consomme)
GRANT SELECT, INSERT, UPDATE ON "notifications", "email_verification_tokens" TO app_runtime;

-- Row-Level Security (ADR 0007) : une notification n'est visible et modifiable que par son destinataire.
-- Les envois automatiques (alertes quotidiennes) écrivent dans le contexte du destinataire.
-- email_verification_tokens : comme password_reset_tokens, sans RLS (lue par empreinte du jeton, avant connexion).
ALTER TABLE "notifications" ENABLE ROW LEVEL SECURITY;
CREATE POLICY notifications_recipient ON "notifications" FOR ALL
  USING ("user_id" = app.current_user_id())
  WITH CHECK ("user_id" = app.current_user_id());

-- ---------------------------------------------------------------------------
-- Échéances des justificatifs exigés des techniciens acceptés (R20), pour les alertes quotidiennes (F12) :
-- par technicien et par type exigé et actif, la date d'expiration la plus lointaine parmi ses justificatifs
-- non refusés et non retirés (un justificatif sans date d'expiration couvre toujours : type ignoré).
-- Lecture transversale réservée à la tâche planifiée : SECURITY DEFINER, renvoie seulement ce qu'il faut
-- pour prévenir le technicien (compte, type, échéance).
-- ---------------------------------------------------------------------------
CREATE FUNCTION app.technician_document_deadlines()
RETURNS TABLE (
  user_id uuid, email app.citext, first_name varchar, technician_profile_id uuid,
  document_type_code varchar, document_type_label varchar, expires_on date
)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT u.id, u.email, u.first_name, p.id, t.code, t.label, max(d.expires_on)
    FROM app.technician_profiles p
    JOIN app.users u ON u.id = p.user_id AND u.status = 'ACTIVE'
    JOIN app.technician_documents d ON d.technician_profile_id = p.id
      AND d.archived_at IS NULL AND d.status <> 'REJECTED'
    JOIN app.technician_document_types t ON t.id = d.document_type_id
      AND t.is_required AND t.is_active
    WHERE p.verification_status = 'ACCEPTED'
    GROUP BY u.id, u.email, u.first_name, p.id, t.code, t.label
    HAVING bool_and(d.expires_on IS NOT NULL)
  $$;
REVOKE ALL ON FUNCTION app.technician_document_deadlines() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.technician_document_deadlines() TO app_runtime;
