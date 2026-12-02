-- CreateEnum
CREATE TYPE "thermal_class" AS ENUM ('HOT', 'COLD');

-- CreateEnum
CREATE TYPE "attribute_value_type" AS ENUM ('TEXT', 'NUMBER', 'BOOLEAN', 'ENUM');

-- CreateTable
CREATE TABLE "equipment_categories" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "parent_id" UUID,
    "thermal_class" "thermal_class" NOT NULL,
    "name" CITEXT NOT NULL,
    "position" INTEGER NOT NULL DEFAULT 0,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_categories_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_types" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "category_id" UUID NOT NULL,
    "name" CITEXT NOT NULL,
    "description" VARCHAR(1000),
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_attribute_definitions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "code" VARCHAR(50) NOT NULL,
    "label" VARCHAR(100) NOT NULL,
    "value_type" "attribute_value_type" NOT NULL,
    "unit" VARCHAR(20),
    "allowed_values" JSONB,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_attribute_definitions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_type_attributes" (
    "equipment_type_id" UUID NOT NULL,
    "attribute_definition_id" UUID NOT NULL,
    "is_required" BOOLEAN NOT NULL DEFAULT false,
    "position" INTEGER NOT NULL DEFAULT 0,
    "removed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_type_attributes_pkey" PRIMARY KEY ("equipment_type_id","attribute_definition_id")
);

-- CreateIndex
CREATE UNIQUE INDEX "equipment_categories_parent_id_name_key" ON "equipment_categories"("parent_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_types_category_id_name_key" ON "equipment_types"("category_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_attribute_definitions_code_key" ON "equipment_attribute_definitions"("code");

-- CreateIndex
CREATE INDEX "equipment_type_attributes_attribute_definition_id_idx" ON "equipment_type_attributes"("attribute_definition_id");

-- AddForeignKey
ALTER TABLE "equipment_categories" ADD CONSTRAINT "equipment_categories_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "equipment_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_types" ADD CONSTRAINT "equipment_types_category_id_fkey" FOREIGN KEY ("category_id") REFERENCES "equipment_categories"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_type_attributes" ADD CONSTRAINT "equipment_type_attributes_equipment_type_id_fkey" FOREIGN KEY ("equipment_type_id") REFERENCES "equipment_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_type_attributes" ADD CONSTRAINT "equipment_type_attributes_attribute_definition_id_fkey" FOREIGN KEY ("attribute_definition_id") REFERENCES "equipment_attribute_definitions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma) : F07, catalogue de référence
-- Données communes à toute la plateforme : pas d'organisation, donc pas de RLS.
-- ---------------------------------------------------------------------------

ALTER TABLE "equipment_categories" ADD CONSTRAINT "equipment_categories_name_check"
  CHECK (length(btrim("name"::text)) BETWEEN 1 AND 100);
ALTER TABLE "equipment_categories" ADD CONSTRAINT "equipment_categories_position_check"
  CHECK ("position" >= 0);
ALTER TABLE "equipment_types" ADD CONSTRAINT "equipment_types_name_check"
  CHECK (length(btrim("name"::text)) BETWEEN 1 AND 150);
ALTER TABLE "equipment_type_attributes" ADD CONSTRAINT "equipment_type_attributes_position_check"
  CHECK ("position" >= 0);
ALTER TABLE "equipment_attribute_definitions" ADD CONSTRAINT "equipment_attribute_definitions_code_check"
  CHECK ("code" ~ '^[a-z][a-z0-9_]{1,49}$');
-- Valeurs permises : obligatoires (tableau non vide) pour ENUM, absentes sinon ; unité réservée à NUMBER
ALTER TABLE "equipment_attribute_definitions" ADD CONSTRAINT "equipment_attribute_definitions_allowed_values_check"
  CHECK (
    ("value_type" = 'ENUM' AND jsonb_typeof("allowed_values") = 'array' AND jsonb_array_length("allowed_values") > 0)
    OR ("value_type" <> 'ENUM' AND "allowed_values" IS NULL)
  );
ALTER TABLE "equipment_attribute_definitions" ADD CONSTRAINT "equipment_attribute_definitions_unit_check"
  CHECK ("unit" IS NULL OR "value_type" = 'NUMBER');

-- Arborescence : une sous-catégorie a la classe thermique de son parent et ne change jamais de parent.
-- (Contrôlé aussi par l'API ; le déclencheur protège la base de toute écriture incohérente.)
CREATE FUNCTION app.equipment_categories_tree_check() RETURNS trigger
  LANGUAGE plpgsql SET search_path = app, pg_temp
  AS $$
  BEGIN
    IF TG_OP = 'UPDATE' AND NEW.parent_id IS DISTINCT FROM OLD.parent_id THEN
      RAISE EXCEPTION 'Une catégorie ne change pas de parent' USING ERRCODE = 'check_violation';
    END IF;
    IF TG_OP = 'UPDATE' AND NEW.thermal_class <> OLD.thermal_class THEN
      RAISE EXCEPTION 'La classe thermique d''une catégorie ne change pas' USING ERRCODE = 'check_violation';
    END IF;
    IF NEW.parent_id IS NOT NULL AND NEW.thermal_class <> (
      SELECT thermal_class FROM app.equipment_categories WHERE id = NEW.parent_id
    ) THEN
      RAISE EXCEPTION 'Une sous-catégorie a la classe thermique de son parent' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END
  $$;
CREATE TRIGGER equipment_categories_tree_check
  BEFORE INSERT OR UPDATE ON "equipment_categories"
  FOR EACH ROW EXECUTE FUNCTION app.equipment_categories_tree_check();

-- Droits de l'API (ADR 0006) : désactivation et retrait logique, jamais de DELETE
GRANT SELECT, INSERT, UPDATE ON "equipment_categories", "equipment_types",
  "equipment_attribute_definitions", "equipment_type_attributes" TO app_runtime;

-- Racines fixes du catalogue (spécification 2.5) : les sous-catégories et types sont créés par l'administration
INSERT INTO "equipment_categories" ("parent_id", "thermal_class", "name", "position") VALUES
  (NULL, 'HOT', 'Chaud', 0),
  (NULL, 'COLD', 'Froid', 1);

-- Permission des routes /v1/admin/catalog (SUPER_ADMIN la possède implicitement)
INSERT INTO "permissions" ("code", "description") VALUES
  ('admin:catalog.manage', 'Gérer le catalogue : catégories, types d''équipements, caractéristiques')
ON CONFLICT ("code") DO NOTHING;
