-- AlterTable
ALTER TABLE "organizations" ADD COLUMN     "suspended_at" TIMESTAMPTZ(6),
ADD COLUMN     "suspension_reason" VARCHAR(1000);

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma) : F06 lot 2, administration des organisations
-- ---------------------------------------------------------------------------

-- Une organisation suspendue a toujours sa date de suspension, et inversement ; motif non vide
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_suspension_check"
  CHECK (("status" = 'SUSPENDED') = ("suspended_at" IS NOT NULL));
ALTER TABLE "organizations" ADD CONSTRAINT "organizations_suspension_reason_check"
  CHECK ("suspension_reason" IS NULL OR ("suspended_at" IS NOT NULL AND length(btrim("suspension_reason")) > 0));

-- Permissions des routes /v1/admin/organizations (catalogue : docs/architecture/routes.md).
-- SUPER_ADMIN les possède implicitement : aucun lien à créer.
INSERT INTO "permissions" ("code", "description") VALUES
  ('admin:organization.read', 'Rechercher et consulter les organisations, leurs membres et établissements'),
  ('admin:organization.suspend', 'Suspendre ou réactiver une organisation')
ON CONFLICT ("code") DO NOTHING;

-- Accès transversal du back-office (ADR 0007) : politiques dédiées, la RLS n'est jamais désactivée.
-- Lecture : admin:organization.read, ou admin:organization.suspend (qui doit voir ce qu'il suspend).
CREATE POLICY organizations_admin_org_select ON "organizations" FOR SELECT
  USING (app.has_platform_permission('admin:organization.read')
      OR app.has_platform_permission('admin:organization.suspend'));
CREATE POLICY organization_memberships_admin_org_select ON "organization_memberships" FOR SELECT
  USING (app.has_platform_permission('admin:organization.read')
      OR app.has_platform_permission('admin:organization.suspend'));
CREATE POLICY establishments_admin_select ON "establishments" FOR SELECT
  USING (app.has_platform_permission('admin:organization.read')
      OR app.has_platform_permission('admin:organization.suspend'));

-- Écriture : seule la suspension / réactivation, par admin:organization.suspend. L'API ne modifie que
-- status, suspended_at et suspension_reason sur cette route (OrganizationsService.setSuspension).
CREATE POLICY organizations_admin_update ON "organizations" FOR UPDATE
  USING (app.has_platform_permission('admin:organization.suspend'))
  WITH CHECK (app.has_platform_permission('admin:organization.suspend'));
