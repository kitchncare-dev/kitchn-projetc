-- CreateEnum
CREATE TYPE "technician_structure" AS ENUM ('INDEPENDENT', 'COMPANY');

-- CreateEnum
CREATE TYPE "technician_verification_status" AS ENUM ('DRAFT', 'SUBMITTED', 'IN_REVIEW', 'CHANGES_REQUESTED', 'ACCEPTED', 'REFUSED', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "technician_document_status" AS ENUM ('PENDING', 'ACCEPTED', 'REJECTED');

-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "technician_structure" "technician_structure";

-- CreateTable
CREATE TABLE "technician_profiles" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "bio" VARCHAR(2000),
    "phone" VARCHAR(30),
    "verification_status" "technician_verification_status" NOT NULL DEFAULT 'DRAFT',
    "submitted_at" TIMESTAMPTZ(6),
    "decided_at" TIMESTAMPTZ(6),
    "decided_by" UUID,
    "decision_reason" VARCHAR(1000),
    "is_available" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "technician_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technician_document_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(50) NOT NULL,
    "label" VARCHAR(150) NOT NULL,
    "description" VARCHAR(1000),
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "requires_expiry" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "position" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "technician_document_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technician_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "technician_profile_id" UUID NOT NULL,
    "document_type_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "expires_on" DATE,
    "status" "technician_document_status" NOT NULL DEFAULT 'PENDING',
    "reviewed_at" TIMESTAMPTZ(6),
    "reviewed_by" UUID,
    "rejection_reason" VARCHAR(1000),
    "archived_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "technician_documents_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "technician_verifications" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "technician_profile_id" UUID NOT NULL,
    "from_status" "technician_verification_status" NOT NULL,
    "to_status" "technician_verification_status" NOT NULL,
    "reason" VARCHAR(1000),
    "actor_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "technician_verifications_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "technician_profiles_user_id_key" ON "technician_profiles"("user_id");

-- CreateIndex
CREATE INDEX "technician_profiles_organization_id_idx" ON "technician_profiles"("organization_id");

-- CreateIndex
CREATE INDEX "technician_profiles_verification_status_idx" ON "technician_profiles"("verification_status");

-- CreateIndex
CREATE INDEX "technician_profiles_decided_by_idx" ON "technician_profiles"("decided_by");

-- CreateIndex
CREATE UNIQUE INDEX "technician_profiles_id_organization_id_key" ON "technician_profiles"("id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "technician_document_types_code_key" ON "technician_document_types"("code");

-- CreateIndex
CREATE INDEX "technician_documents_technician_profile_id_organization_id_idx" ON "technician_documents"("technician_profile_id", "organization_id");

-- CreateIndex
CREATE INDEX "technician_documents_organization_id_idx" ON "technician_documents"("organization_id");

-- CreateIndex
CREATE INDEX "technician_documents_document_type_id_idx" ON "technician_documents"("document_type_id");

-- CreateIndex
CREATE INDEX "technician_documents_reviewed_by_idx" ON "technician_documents"("reviewed_by");

-- CreateIndex
CREATE INDEX "technician_documents_created_by_idx" ON "technician_documents"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "technician_documents_file_id_organization_id_key" ON "technician_documents"("file_id", "organization_id");

-- CreateIndex
CREATE INDEX "technician_verifications_technician_profile_id_organization_idx" ON "technician_verifications"("technician_profile_id", "organization_id");

-- CreateIndex
CREATE INDEX "technician_verifications_organization_id_idx" ON "technician_verifications"("organization_id");

-- AddForeignKey
ALTER TABLE "technician_profiles" ADD CONSTRAINT "technician_profiles_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_profiles" ADD CONSTRAINT "technician_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_profiles" ADD CONSTRAINT "technician_profiles_decided_by_fkey" FOREIGN KEY ("decided_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_documents" ADD CONSTRAINT "technician_documents_technician_profile_id_organization_id_fkey" FOREIGN KEY ("technician_profile_id", "organization_id") REFERENCES "technician_profiles"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_documents" ADD CONSTRAINT "technician_documents_document_type_id_fkey" FOREIGN KEY ("document_type_id") REFERENCES "technician_document_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_documents" ADD CONSTRAINT "technician_documents_file_id_organization_id_fkey" FOREIGN KEY ("file_id", "organization_id") REFERENCES "files"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_documents" ADD CONSTRAINT "technician_documents_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_documents" ADD CONSTRAINT "technician_documents_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "technician_verifications" ADD CONSTRAINT "technician_verifications_technician_profile_id_organizatio_fkey" FOREIGN KEY ("technician_profile_id", "organization_id") REFERENCES "technician_profiles"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Ajouts manuels (non produits par Prisma) : F10, techniciens
-- ===========================================================================

-- La structure (indépendant / société) ne concerne que les organisations techniciennes
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_technician_structure_check"
  CHECK ("technician_structure" IS NULL OR "type" = 'TECHNICIAN');

ALTER TABLE "technician_profiles" ADD CONSTRAINT "technician_profiles_texts_check"
  CHECK (
    ("bio" IS NULL OR length(btrim("bio")) > 0)
    AND ("phone" IS NULL OR length(btrim("phone")) > 0)
    AND ("decision_reason" IS NULL OR length(btrim("decision_reason")) > 0)
  );
-- Un refus ou une suspension a toujours un motif
ALTER TABLE "technician_profiles" ADD CONSTRAINT "technician_profiles_decision_check"
  CHECK ("verification_status" NOT IN ('REFUSED', 'SUSPENDED', 'CHANGES_REQUESTED') OR "decision_reason" IS NOT NULL);

ALTER TABLE "technician_document_types" ADD CONSTRAINT "technician_document_types_code_check"
  CHECK ("code" ~ '^[A-Z][A-Z0-9_]{1,49}$');
ALTER TABLE "technician_document_types" ADD CONSTRAINT "technician_document_types_label_check"
  CHECK (length(btrim("label")) > 0 AND "position" >= 0);

-- Justificatif refusé ⇔ motif ; revue datée
ALTER TABLE "technician_documents" ADD CONSTRAINT "technician_documents_review_check"
  CHECK (
    ("status" = 'REJECTED') = ("rejection_reason" IS NOT NULL)
    AND ("status" = 'PENDING' OR "reviewed_at" IS NOT NULL)
  );

-- Un profil technicien appartient à une organisation technicienne (lecture avec les droits du propriétaire)
CREATE FUNCTION app.technician_profiles_organization_check() RETURNS trigger
  LANGUAGE plpgsql SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
  BEGIN
    IF (SELECT type FROM app.organizations WHERE id = NEW.organization_id) <> 'TECHNICIAN' THEN
      RAISE EXCEPTION 'Un profil technicien appartient à une organisation technicienne' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END
  $$;
REVOKE ALL ON FUNCTION app.technician_profiles_organization_check() FROM PUBLIC;
CREATE TRIGGER technician_profiles_organization_check
  BEFORE INSERT OR UPDATE OF "organization_id" ON "technician_profiles"
  FOR EACH ROW EXECUTE FUNCTION app.technician_profiles_organization_check();

-- Droits de l'API (ADR 0006) : pas de DELETE ; historique de validation en ajout seul
GRANT SELECT, INSERT, UPDATE ON "technician_profiles", "technician_document_types", "technician_documents" TO app_runtime;
GRANT SELECT, INSERT ON "technician_verifications" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007) : le technicien (membre de son organisation) voit son dossier ;
-- l'administration le lit (admin:technician.read ou .verify) et décide (admin:technician.verify).
-- Types de justificatifs : référence, sans RLS.
-- ---------------------------------------------------------------------------
ALTER TABLE "technician_profiles" ENABLE ROW LEVEL SECURITY;
CREATE POLICY technician_profiles_member ON "technician_profiles" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY technician_profiles_admin_select ON "technician_profiles" FOR SELECT
  USING (app.has_platform_permission('admin:technician.read') OR app.has_platform_permission('admin:technician.verify'));
CREATE POLICY technician_profiles_admin_update ON "technician_profiles" FOR UPDATE
  USING (app.has_platform_permission('admin:technician.verify'))
  WITH CHECK (app.has_platform_permission('admin:technician.verify'));

ALTER TABLE "technician_documents" ENABLE ROW LEVEL SECURITY;
CREATE POLICY technician_documents_member ON "technician_documents" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY technician_documents_admin_select ON "technician_documents" FOR SELECT
  USING (app.has_platform_permission('admin:technician.read') OR app.has_platform_permission('admin:technician.verify'));
CREATE POLICY technician_documents_admin_update ON "technician_documents" FOR UPDATE
  USING (app.has_platform_permission('admin:technician.verify'))
  WITH CHECK (app.has_platform_permission('admin:technician.verify'));

ALTER TABLE "technician_verifications" ENABLE ROW LEVEL SECURITY;
CREATE POLICY technician_verifications_member ON "technician_verifications" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY technician_verifications_admin_select ON "technician_verifications" FOR SELECT
  USING (app.has_platform_permission('admin:technician.read') OR app.has_platform_permission('admin:technician.verify'));
CREATE POLICY technician_verifications_admin_insert ON "technician_verifications" FOR INSERT
  WITH CHECK (app.has_platform_permission('admin:technician.verify'));

-- Lecture par l'administration des organisations techniciennes et des fichiers de justificatifs (rien d'autre)
CREATE POLICY organizations_admin_technician_select ON "organizations" FOR SELECT
  USING ("type" = 'TECHNICIAN'
    AND (app.has_platform_permission('admin:technician.read') OR app.has_platform_permission('admin:technician.verify')));
CREATE POLICY files_admin_technician_select ON "files" FOR SELECT
  USING ((app.has_platform_permission('admin:technician.read') OR app.has_platform_permission('admin:technician.verify'))
    AND "id" IN (SELECT "file_id" FROM app.technician_documents));

-- ---------------------------------------------------------------------------
-- Données de référence
-- ---------------------------------------------------------------------------
INSERT INTO "permissions" ("code", "description") VALUES
  ('admin:technician.read', 'Consulter les dossiers des techniciens et leurs justificatifs'),
  ('admin:technician.verify', 'Instruire et décider les dossiers des techniciens, configurer les justificatifs')
ON CONFLICT ("code") DO NOTHING;

-- Justificatifs (spécification 2.8 ; exigés : immatriculation, identité, assurance, décision du 2026-12-03), configurables ensuite
INSERT INTO "technician_document_types" ("code", "label", "description", "is_required", "requires_expiry", "position") VALUES
  ('REGISTRATION', 'Justificatif d''immatriculation', 'Extrait Kbis, avis de situation INSEE ou justificatif d''inscription au répertoire des métiers, correspondant au SIRET déclaré', true, false, 0),
  ('IDENTITY', 'Pièce d''identité', 'Carte d''identité, passeport ou titre de séjour en cours de validité', true, true, 1),
  ('INSURANCE', 'Assurance responsabilité civile professionnelle', 'Attestation en cours de validité', true, true, 2),
  ('REFRIGERANT_CERTIFICATE', 'Attestation de capacité (fluides frigorigènes)', 'Nécessaire pour intervenir sur les circuits frigorifiques', false, true, 3),
  ('ELECTRICAL_CLEARANCE', 'Habilitation électrique', NULL, false, true, 4),
  ('OTHER', 'Autre justificatif', NULL, false, false, 5)
ON CONFLICT ("code") DO NOTHING;
