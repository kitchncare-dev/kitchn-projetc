-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "actor_user_id" UUID,
    "action" VARCHAR(100) NOT NULL,
    "resource_type" VARCHAR(50) NOT NULL,
    "resource_id" VARCHAR(100),
    "organization_id" UUID,
    "before" JSONB,
    "after" JSONB,
    "reason" VARCHAR(1000),
    "request_id" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "audit_logs_created_at_idx" ON "audit_logs"("created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_actor_user_id_created_at_idx" ON "audit_logs"("actor_user_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_organization_id_created_at_idx" ON "audit_logs"("organization_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_resource_type_resource_id_idx" ON "audit_logs"("resource_type", "resource_id");

-- CreateIndex
CREATE INDEX "audit_logs_action_idx" ON "audit_logs"("action");

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma)
-- ---------------------------------------------------------------------------

ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_action_format_check"
  CHECK ("action" ~ '^[a-z_]+\.[a-z_]+$');
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_reason_not_blank_check"
  CHECK ("reason" IS NULL OR length(btrim("reason")) > 0);

-- Droits de l'API (ADR 0006) : ajout seul, le passé ne se réécrit pas (ni UPDATE, ni DELETE)
GRANT INSERT, SELECT ON "audit_logs" TO app_runtime;

-- L'utilisateur de la requête a-t-il cette permission plateforme ? SUPER_ADMIN les a toutes.
-- Même règle que PermissionsService.hasPlatformPermission ; réutilisable par l'accès transversal du back-office (F06).
CREATE FUNCTION app.has_platform_permission(permission_code text) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT EXISTS (
      SELECT 1
      FROM app.user_roles ur
      JOIN app.roles r ON r.id = ur.role_id
      WHERE ur.user_id = app.current_user_id()
        AND ur.revoked_at IS NULL
        AND r.scope = 'PLATFORM'
        AND (
          r.code = 'SUPER_ADMIN'
          OR EXISTS (
            SELECT 1
            FROM app.role_permissions rp
            JOIN app.permissions p ON p.id = rp.permission_id
            WHERE rp.role_id = r.id AND rp.revoked_at IS NULL AND p.code = permission_code
          )
        )
    )
  $$;
REVOKE ALL ON FUNCTION app.has_platform_permission(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.has_platform_permission(text) TO app_runtime;

-- Row-Level Security (ADR 0007) : la table porte organization_id, mais le journal n'est lu que par
-- l'administration de la plateforme. Écriture : toute requête de l'API (une connexion échouée n'a pas
-- d'utilisateur) ; l'auteur est fixé par AuditService, seul code qui écrit ici.
-- L'insertion se fait sans RETURNING (createMany) : la ligne écrite n'a pas à être lisible par son auteur.
ALTER TABLE "audit_logs" ENABLE ROW LEVEL SECURITY;
CREATE POLICY audit_logs_select ON "audit_logs" FOR SELECT
  USING (app.has_platform_permission('admin:audit.read'));
CREATE POLICY audit_logs_insert ON "audit_logs" FOR INSERT
  WITH CHECK (true);

-- Permission de la route de consultation (catalogue : docs/architecture/routes.md)
INSERT INTO "permissions" ("code", "description") VALUES
  ('admin:audit.read', 'Consulter le journal d''audit')
ON CONFLICT ("code") DO NOTHING;
