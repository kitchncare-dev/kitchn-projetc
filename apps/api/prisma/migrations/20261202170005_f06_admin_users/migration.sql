-- F06 (lot 1) : administration des comptes. Aucun changement de schéma Prisma : migration créée vide par
-- « npm run db:migration », puis écrite à la main (permissions, politiques RLS).

-- Permissions des routes /v1/admin/users (catalogue : docs/architecture/routes.md).
-- SUPER_ADMIN les possède implicitement : aucun lien à créer.
INSERT INTO "permissions" ("code", "description") VALUES
  ('admin:user.read', 'Rechercher et consulter les comptes utilisateurs'),
  ('admin:user.suspend', 'Suspendre ou réactiver un compte utilisateur')
ON CONFLICT ("code") DO NOTHING;

-- Accès transversal du back-office (ADR 0007) : une politique dédiée, jamais la RLS désactivée.
-- Le détail d'un compte montre ses organisations : lecture des appartenances et des organisations
-- pour qui a admin:user.read. Ces politiques permissives s'ajoutent à celles de F04 ; lecture seule.
CREATE POLICY organization_memberships_admin_select ON "organization_memberships" FOR SELECT
  USING (app.has_platform_permission('admin:user.read'));
CREATE POLICY organizations_admin_select ON "organizations" FOR SELECT
  USING (app.has_platform_permission('admin:user.read'));
