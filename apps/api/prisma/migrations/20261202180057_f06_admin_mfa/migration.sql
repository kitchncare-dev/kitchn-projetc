-- AlterTable
ALTER TABLE "auth_sessions" ADD COLUMN     "mfa_verified_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "mfa_enabled_at" TIMESTAMPTZ(6),
ADD COLUMN     "mfa_last_used_step" INTEGER,
ADD COLUMN     "mfa_recovery_hash" TEXT,
ADD COLUMN     "mfa_secret_encrypted" TEXT;

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma) : F06 lot 3, MFA des administrateurs
-- ---------------------------------------------------------------------------

-- MFA activée ⇒ secret et phrase de secours présents ; phrase de secours ⇒ MFA activée
ALTER TABLE "users" ADD CONSTRAINT "users_mfa_enabled_check"
  CHECK ("mfa_enabled_at" IS NULL OR ("mfa_secret_encrypted" IS NOT NULL AND "mfa_recovery_hash" IS NOT NULL));
ALTER TABLE "users" ADD CONSTRAINT "users_mfa_recovery_check"
  CHECK ("mfa_recovery_hash" IS NULL OR "mfa_enabled_at" IS NOT NULL);
-- Droits : inchangés (users et auth_sessions : SELECT, INSERT, UPDATE pour app_runtime)
