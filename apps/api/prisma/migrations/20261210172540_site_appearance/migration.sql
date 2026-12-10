-- CreateTable
CREATE TABLE "appearance_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version" INTEGER NOT NULL,
    "palette" VARCHAR(20) NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "appearance_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "appearance_settings_version_key" ON "appearance_settings"("version");

-- ---------------------------------------------------------------------------
-- Complété à la main : contraintes, valeur de départ, droits (ADR 0006), permission
-- ---------------------------------------------------------------------------
ALTER TABLE "appearance_settings"
  ADD CONSTRAINT "appearance_settings_version_positive" CHECK ("version" >= 1),
  ADD CONSTRAINT "appearance_settings_palette" CHECK ("palette" IN ('cuivre', 'encre', 'inox'));

-- Palette de départ : cuivre (identité décidée le 2026-12-05)
INSERT INTO "appearance_settings" ("version", "palette") VALUES (1, 'cuivre');

-- Paramètres en ajout seul : ni UPDATE ni DELETE ; table commune à tout le site, sans organisation (pas de RLS)
GRANT SELECT, INSERT ON "appearance_settings" TO app_runtime;

-- Permission plateforme, accordée à aucun rôle (SUPER_ADMIN a toutes les permissions)
INSERT INTO "permissions" ("code", "description") VALUES
  ('admin:appearance.manage', 'Modifier l''apparence du site (palette de couleurs) pour tous les visiteurs')
ON CONFLICT ("code") DO NOTHING;
