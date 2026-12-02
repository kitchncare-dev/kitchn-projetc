-- F04 : organisations, membres, invitations et établissements.
-- Généré par « npm run db:migration », puis complété à la main en fin de fichier.
-- Uniquement des créations : compatible avec la version précédente.
-- Row-Level Security : posée par une migration dédiée (voir docs/fonctionnalites/F04-organisations-etablissements.md).

-- CreateEnum
CREATE TYPE "organization_type" AS ENUM ('CUSTOMER', 'TECHNICIAN');

-- CreateEnum
CREATE TYPE "organization_status" AS ENUM ('ACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "invitation_status" AS ENUM ('PENDING', 'ACCEPTED', 'DECLINED', 'CANCELLED');

-- CreateTable
CREATE TABLE "organizations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "type" "organization_type" NOT NULL,
    "legal_name" VARCHAR(200) NOT NULL,
    "trade_name" VARCHAR(200),
    "siret" VARCHAR(14),
    "legal_form" VARCHAR(50),
    "address_line1" VARCHAR(200),
    "address_line2" VARCHAR(200),
    "postal_code" VARCHAR(20),
    "city" VARCHAR(100),
    "country_code" CHAR(2) NOT NULL DEFAULT 'FR',
    "status" "organization_status" NOT NULL DEFAULT 'ACTIVE',
    "created_by" UUID NOT NULL,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organizations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_memberships" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "granted_by" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_memberships_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "organization_invitations" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "email" CITEXT NOT NULL,
    "role_id" UUID NOT NULL,
    "status" "invitation_status" NOT NULL DEFAULT 'PENDING',
    "invited_by" UUID NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "responded_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_invitations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "establishments" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "name" VARCHAR(200) NOT NULL,
    "address_line1" VARCHAR(200) NOT NULL,
    "address_line2" VARCHAR(200),
    "postal_code" VARCHAR(20) NOT NULL,
    "city" VARCHAR(100) NOT NULL,
    "country_code" CHAR(2) NOT NULL DEFAULT 'FR',
    "contact_name" VARCHAR(200),
    "contact_phone" VARCHAR(30),
    "access_instructions" TEXT,
    "archived_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "establishments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "establishment_memberships" (
    "establishment_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "granted_by" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "establishment_memberships_pkey" PRIMARY KEY ("establishment_id","user_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "organizations_siret_key" ON "organizations"("siret");

-- CreateIndex
CREATE INDEX "organizations_created_by_idx" ON "organizations"("created_by");

-- CreateIndex
CREATE INDEX "organization_memberships_user_id_idx" ON "organization_memberships"("user_id");

-- CreateIndex
CREATE INDEX "organization_memberships_role_id_idx" ON "organization_memberships"("role_id");

-- CreateIndex
CREATE UNIQUE INDEX "organization_memberships_organization_id_user_id_key" ON "organization_memberships"("organization_id", "user_id");

-- CreateIndex
CREATE INDEX "organization_invitations_email_idx" ON "organization_invitations"("email");

-- CreateIndex
CREATE INDEX "organization_invitations_role_id_idx" ON "organization_invitations"("role_id");

-- CreateIndex
CREATE INDEX "organization_invitations_invited_by_idx" ON "organization_invitations"("invited_by");

-- CreateIndex
CREATE UNIQUE INDEX "organization_invitations_organization_id_email_key" ON "organization_invitations"("organization_id", "email");

-- CreateIndex
CREATE INDEX "establishments_organization_id_idx" ON "establishments"("organization_id");

-- CreateIndex
CREATE INDEX "establishment_memberships_user_id_idx" ON "establishment_memberships"("user_id");

-- CreateIndex
CREATE INDEX "establishment_memberships_granted_by_idx" ON "establishment_memberships"("granted_by");

-- AddForeignKey
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_invited_by_fkey" FOREIGN KEY ("invited_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "establishments" ADD CONSTRAINT "establishments_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "establishment_memberships" ADD CONSTRAINT "establishment_memberships_establishment_id_fkey" FOREIGN KEY ("establishment_id") REFERENCES "establishments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "establishment_memberships" ADD CONSTRAINT "establishment_memberships_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "establishment_memberships" ADD CONSTRAINT "establishment_memberships_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Compléments écrits à la main
-- ---------------------------------------------------------------------------

-- Cohérence des données
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_siret_check"
  CHECK ("siret" IS NULL OR "siret" ~ '^[0-9]{14}$');
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_country_code_check"
  CHECK ("country_code" ~ '^[A-Z]{2}$');
ALTER TABLE "establishments" ADD CONSTRAINT "establishments_country_code_check"
  CHECK ("country_code" ~ '^[A-Z]{2}$');
ALTER TABLE "organization_memberships" ADD CONSTRAINT "organization_memberships_revocation_check"
  CHECK ("revoked_by" IS NULL OR "revoked_at" IS NOT NULL);
ALTER TABLE "organization_invitations" ADD CONSTRAINT "organization_invitations_response_check"
  CHECK (("status" = 'PENDING') = ("responded_at" IS NULL));

-- Droits de l'API (ADR 0006) : pas de DELETE (retraits et archivages = mises à jour)
GRANT SELECT, INSERT, UPDATE ON "organizations" TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON "organization_memberships" TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON "organization_invitations" TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON "establishments" TO app_runtime;
GRANT SELECT, INSERT, UPDATE ON "establishment_memberships" TO app_runtime;

-- Rôles d'organisation et permissions : catalogue PROVISOIRE (règle R18, à valider par le propriétaire).
INSERT INTO "roles" ("code", "scope") VALUES
  ('CUSTOMER_OWNER', 'CUSTOMER'),
  ('CUSTOMER_MANAGER', 'CUSTOMER'),
  ('CUSTOMER_EMPLOYEE', 'CUSTOMER'),
  ('TECHNICIAN_OWNER', 'TECHNICIAN'),
  ('TECHNICIAN_MEMBER', 'TECHNICIAN')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "permissions" ("code", "description") VALUES
  ('organization.read', 'Consulter l''organisation et ses membres'),
  ('organization.update', 'Modifier les informations de l''organisation'),
  ('organization.manage_members', 'Inviter, changer le rôle ou retirer des membres'),
  ('establishment.read', 'Consulter les établissements auxquels on a accès'),
  ('establishment.create', 'Créer un établissement'),
  ('establishment.update', 'Modifier ou archiver un établissement'),
  ('establishment.access_all', 'Accéder à tous les établissements de l''organisation (sinon : ceux attribués)')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
  ('CUSTOMER_OWNER', 'organization.read'),
  ('CUSTOMER_OWNER', 'organization.update'),
  ('CUSTOMER_OWNER', 'organization.manage_members'),
  ('CUSTOMER_OWNER', 'establishment.read'),
  ('CUSTOMER_OWNER', 'establishment.create'),
  ('CUSTOMER_OWNER', 'establishment.update'),
  ('CUSTOMER_OWNER', 'establishment.access_all'),
  ('CUSTOMER_MANAGER', 'organization.read'),
  ('CUSTOMER_MANAGER', 'establishment.read'),
  ('CUSTOMER_MANAGER', 'establishment.update'),
  ('CUSTOMER_EMPLOYEE', 'organization.read'),
  ('CUSTOMER_EMPLOYEE', 'establishment.read'),
  ('TECHNICIAN_OWNER', 'organization.read'),
  ('TECHNICIAN_OWNER', 'organization.update'),
  ('TECHNICIAN_OWNER', 'organization.manage_members'),
  ('TECHNICIAN_MEMBER', 'organization.read')
) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
