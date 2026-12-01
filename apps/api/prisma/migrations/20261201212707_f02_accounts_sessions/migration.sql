-- F02 : comptes, sessions et documents légaux (docs/fonctionnalites/F02-comptes-authentification.md).
-- Généré par « prisma migrate dev --create-only », puis complété à la main :
-- extension citext, contraintes CHECK, droits du rôle app_runtime, version 0 provisoire des CGU.

-- Adresses e-mail insensibles à la casse. L'extension est créée dans le schéma « app »
-- pour que le type CITEXT soit visible depuis ce schéma.
CREATE EXTENSION IF NOT EXISTS citext SCHEMA app;

-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "device_type" AS ENUM ('WEB', 'IOS', 'ANDROID');

-- CreateEnum
CREATE TYPE "legal_document_type" AS ENUM ('TERMS', 'PRIVACY');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "email" CITEXT NOT NULL,
    "email_verified_at" TIMESTAMPTZ(6),
    "password_hash" TEXT NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "phone" VARCHAR(30),
    "status" "user_status" NOT NULL DEFAULT 'ACTIVE',
    "suspended_at" TIMESTAMPTZ(6),
    "suspension_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_sessions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "token_family_id" UUID NOT NULL,
    "refresh_token_hash" TEXT NOT NULL,
    "device_name" VARCHAR(100),
    "device_type" "device_type" NOT NULL DEFAULT 'WEB',
    "user_agent" VARCHAR(500),
    "ip_address" INET,
    "session_started_at" TIMESTAMPTZ(6) NOT NULL,
    "absolute_expires_at" TIMESTAMPTZ(6) NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "last_used_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "rotated_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "revocation_reason" VARCHAR(50),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "legal_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "type" "legal_document_type" NOT NULL,
    "version" VARCHAR(50) NOT NULL,
    "url" TEXT,
    "published_at" TIMESTAMPTZ(6) NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "legal_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_legal_acceptances" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "user_id" UUID NOT NULL,
    "legal_document_id" UUID NOT NULL,
    "accepted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_legal_acceptances_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "users_email_key" ON "users"("email");

-- CreateIndex
CREATE UNIQUE INDEX "auth_sessions_refresh_token_hash_key" ON "auth_sessions"("refresh_token_hash");

-- CreateIndex
CREATE INDEX "auth_sessions_user_id_idx" ON "auth_sessions"("user_id");

-- CreateIndex
CREATE INDEX "auth_sessions_token_family_id_idx" ON "auth_sessions"("token_family_id");

-- CreateIndex
CREATE UNIQUE INDEX "legal_documents_type_version_key" ON "legal_documents"("type", "version");

-- CreateIndex
CREATE INDEX "user_legal_acceptances_legal_document_id_idx" ON "user_legal_acceptances"("legal_document_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_legal_acceptances_user_id_legal_document_id_key" ON "user_legal_acceptances"("user_id", "legal_document_id");

-- AddForeignKey
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_legal_acceptances" ADD CONSTRAINT "user_legal_acceptances_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_legal_acceptances" ADD CONSTRAINT "user_legal_acceptances_legal_document_id_fkey" FOREIGN KEY ("legal_document_id") REFERENCES "legal_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Contraintes de cohérence (garanties par la base, même en cas de bug de l'API)
ALTER TABLE "users" ADD CONSTRAINT "users_suspension_check"
  CHECK (("status" = 'SUSPENDED') = ("suspended_at" IS NOT NULL));
ALTER TABLE "auth_sessions" ADD CONSTRAINT "auth_sessions_expiry_check"
  CHECK ("expires_at" <= "absolute_expires_at" AND "session_started_at" <= "absolute_expires_at");

-- Droits de l'API (ADR 0006) : pas de DELETE (révocation et suspension = mises à jour) ;
-- documents légaux en lecture seule ; acceptations en ajout seul.
GRANT SELECT, INSERT, UPDATE ON "users" TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON "auth_sessions" TO app_runtime;
GRANT SELECT ON "legal_documents" TO app_runtime;
GRANT SELECT, INSERT ON "user_legal_acceptances" TO app_runtime;

-- Version 0 provisoire des documents légaux (décision du propriétaire, 2026-12-01) :
-- l'acceptation est enregistrée dès maintenant ; la vraie version sera publiée par une migration ultérieure.
INSERT INTO "legal_documents" ("type", "version", "url", "published_at") VALUES
  ('TERMS', '0-provisoire', NULL, '2026-12-01T00:00:00Z'),
  ('PRIVACY', '0-provisoire', NULL, '2026-12-01T00:00:00Z');
