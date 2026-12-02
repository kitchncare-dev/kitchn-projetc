/*
  Warnings:

  - A unique constraint covering the columns `[id,organization_id]` on the table `establishments` will be added. If there are existing duplicate values, this will fail.
  - A unique constraint covering the columns `[id,organization_id]` on the table `organization_memberships` will be added. If there are existing duplicate values, this will fail.

*/
-- CreateEnum
CREATE TYPE "date_precision" AS ENUM ('DAY', 'MONTH', 'YEAR');

-- CreateEnum
CREATE TYPE "purchase_condition" AS ENUM ('NEW', 'USED');

-- CreateEnum
CREATE TYPE "yes_no_unknown" AS ENUM ('YES', 'NO', 'UNKNOWN');

-- CreateEnum
CREATE TYPE "issue_frequency" AS ENUM ('ONCE', 'SEVERAL', 'FREQUENT');

-- CreateEnum
CREATE TYPE "equipment_event_type" AS ENUM ('CREATED', 'UPDATED', 'MOVED', 'ARCHIVED', 'RESTORED', 'DOCUMENT_ADDED', 'DOCUMENT_ARCHIVED');

-- CreateEnum
CREATE TYPE "equipment_document_kind" AS ENUM ('PHOTO', 'SERIAL_PLATE', 'WARRANTY', 'INVOICE', 'MANUAL', 'OTHER');

-- CreateEnum
CREATE TYPE "file_scan_status" AS ENUM ('NOT_SCANNED', 'CLEAN', 'INFECTED');

-- CreateTable
CREATE TABLE "equipment_brands" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "name" CITEXT NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_brands_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_brand_types" (
    "brand_id" UUID NOT NULL,
    "equipment_type_id" UUID NOT NULL,
    "removed_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_brand_types_pkey" PRIMARY KEY ("brand_id","equipment_type_id")
);

-- CreateTable
CREATE TABLE "organization_member_permissions" (
    "membership_id" UUID NOT NULL,
    "permission_id" UUID NOT NULL,
    "organization_id" UUID NOT NULL,
    "granted_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "granted_by" UUID,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "organization_member_permissions_pkey" PRIMARY KEY ("membership_id","permission_id")
);

-- CreateTable
CREATE TABLE "libraries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "establishment_id" UUID NOT NULL,
    "name" CITEXT NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "libraries_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "library_id" UUID NOT NULL,
    "thermal_class" "thermal_class" NOT NULL,
    "equipment_type_id" UUID,
    "custom_type_name" VARCHAR(150),
    "name" VARCHAR(150),
    "brand_id" UUID,
    "custom_brand_name" VARCHAR(100),
    "model" VARCHAR(100),
    "serial_number" VARCHAR(100),
    "purchase_date" DATE,
    "purchase_date_precision" "date_precision",
    "purchase_condition" "purchase_condition",
    "warranty_status" "yes_no_unknown" NOT NULL DEFAULT 'UNKNOWN',
    "warranty_end_date" DATE,
    "power_kw" DECIMAL(8,2),
    "known_issues" "yes_no_unknown" NOT NULL DEFAULT 'UNKNOWN',
    "issue_frequency" "issue_frequency",
    "replaced_parts" VARCHAR(1000),
    "description" VARCHAR(2000),
    "location_in_establishment" VARCHAR(200),
    "attributes" JSONB NOT NULL DEFAULT '{}',
    "archived_at" TIMESTAMPTZ(6),
    "version" INTEGER NOT NULL DEFAULT 1,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_events" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "event_type" "equipment_event_type" NOT NULL,
    "actor_user_id" UUID,
    "details" JSONB,
    "occurred_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "files" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "storage_key" VARCHAR(300) NOT NULL,
    "original_name" VARCHAR(255) NOT NULL,
    "mime_type" VARCHAR(100) NOT NULL,
    "size_bytes" INTEGER NOT NULL,
    "sha256" CHAR(64) NOT NULL,
    "uploaded_by" UUID NOT NULL,
    "scan_status" "file_scan_status" NOT NULL DEFAULT 'NOT_SCANNED',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "files_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "equipment_documents" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "kind" "equipment_document_kind" NOT NULL,
    "title" VARCHAR(150),
    "archived_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_documents_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "equipment_brands_name_key" ON "equipment_brands"("name");

-- CreateIndex
CREATE INDEX "equipment_brand_types_equipment_type_id_idx" ON "equipment_brand_types"("equipment_type_id");

-- CreateIndex
CREATE INDEX "organization_member_permissions_membership_id_organization__idx" ON "organization_member_permissions"("membership_id", "organization_id");

-- CreateIndex
CREATE INDEX "organization_member_permissions_organization_id_idx" ON "organization_member_permissions"("organization_id");

-- CreateIndex
CREATE INDEX "organization_member_permissions_permission_id_idx" ON "organization_member_permissions"("permission_id");

-- CreateIndex
CREATE INDEX "organization_member_permissions_granted_by_idx" ON "organization_member_permissions"("granted_by");

-- CreateIndex
CREATE INDEX "organization_member_permissions_revoked_by_idx" ON "organization_member_permissions"("revoked_by");

-- CreateIndex
CREATE INDEX "libraries_establishment_id_organization_id_idx" ON "libraries"("establishment_id", "organization_id");

-- CreateIndex
CREATE INDEX "libraries_organization_id_idx" ON "libraries"("organization_id");

-- CreateIndex
CREATE INDEX "libraries_created_by_idx" ON "libraries"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "libraries_establishment_id_name_key" ON "libraries"("establishment_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "libraries_id_organization_id_key" ON "libraries"("id", "organization_id");

-- CreateIndex
CREATE INDEX "equipment_library_id_organization_id_idx" ON "equipment"("library_id", "organization_id");

-- CreateIndex
CREATE INDEX "equipment_organization_id_created_at_idx" ON "equipment"("organization_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "equipment_equipment_type_id_idx" ON "equipment"("equipment_type_id");

-- CreateIndex
CREATE INDEX "equipment_brand_id_idx" ON "equipment"("brand_id");

-- CreateIndex
CREATE INDEX "equipment_created_by_idx" ON "equipment"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_id_organization_id_key" ON "equipment"("id", "organization_id");

-- CreateIndex
CREATE INDEX "equipment_events_equipment_id_organization_id_idx" ON "equipment_events"("equipment_id", "organization_id");

-- CreateIndex
CREATE INDEX "equipment_events_equipment_id_occurred_at_idx" ON "equipment_events"("equipment_id", "occurred_at" DESC);

-- CreateIndex
CREATE INDEX "equipment_events_organization_id_idx" ON "equipment_events"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "files_storage_key_key" ON "files"("storage_key");

-- CreateIndex
CREATE INDEX "files_organization_id_idx" ON "files"("organization_id");

-- CreateIndex
CREATE INDEX "files_uploaded_by_idx" ON "files"("uploaded_by");

-- CreateIndex
CREATE UNIQUE INDEX "files_id_organization_id_key" ON "files"("id", "organization_id");

-- CreateIndex
CREATE INDEX "equipment_documents_equipment_id_organization_id_idx" ON "equipment_documents"("equipment_id", "organization_id");

-- CreateIndex
CREATE INDEX "equipment_documents_organization_id_idx" ON "equipment_documents"("organization_id");

-- CreateIndex
CREATE INDEX "equipment_documents_created_by_idx" ON "equipment_documents"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "equipment_documents_file_id_organization_id_key" ON "equipment_documents"("file_id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "establishments_id_organization_id_key" ON "establishments"("id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "organization_memberships_id_organization_id_key" ON "organization_memberships"("id", "organization_id");

-- AddForeignKey
ALTER TABLE "equipment_brand_types" ADD CONSTRAINT "equipment_brand_types_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "equipment_brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_brand_types" ADD CONSTRAINT "equipment_brand_types_equipment_type_id_fkey" FOREIGN KEY ("equipment_type_id") REFERENCES "equipment_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_member_permissions" ADD CONSTRAINT "organization_member_permissions_membership_id_organization_fkey" FOREIGN KEY ("membership_id", "organization_id") REFERENCES "organization_memberships"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_member_permissions" ADD CONSTRAINT "organization_member_permissions_permission_id_fkey" FOREIGN KEY ("permission_id") REFERENCES "permissions"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_member_permissions" ADD CONSTRAINT "organization_member_permissions_granted_by_fkey" FOREIGN KEY ("granted_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "organization_member_permissions" ADD CONSTRAINT "organization_member_permissions_revoked_by_fkey" FOREIGN KEY ("revoked_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "libraries" ADD CONSTRAINT "libraries_establishment_id_organization_id_fkey" FOREIGN KEY ("establishment_id", "organization_id") REFERENCES "establishments"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "libraries" ADD CONSTRAINT "libraries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_library_id_organization_id_fkey" FOREIGN KEY ("library_id", "organization_id") REFERENCES "libraries"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_equipment_type_id_fkey" FOREIGN KEY ("equipment_type_id") REFERENCES "equipment_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_brand_id_fkey" FOREIGN KEY ("brand_id") REFERENCES "equipment_brands"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_events" ADD CONSTRAINT "equipment_events_equipment_id_organization_id_fkey" FOREIGN KEY ("equipment_id", "organization_id") REFERENCES "equipment"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "files" ADD CONSTRAINT "files_uploaded_by_fkey" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_documents" ADD CONSTRAINT "equipment_documents_equipment_id_organization_id_fkey" FOREIGN KEY ("equipment_id", "organization_id") REFERENCES "equipment"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_documents" ADD CONSTRAINT "equipment_documents_file_id_organization_id_fkey" FOREIGN KEY ("file_id", "organization_id") REFERENCES "files"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_documents" ADD CONSTRAINT "equipment_documents_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Ajouts manuels (non produits par Prisma) : F08, bibliothèques et équipements
-- Les deux unicités (id, organization_id) ajoutées sur establishments et organization_memberships ne peuvent pas
-- échouer : id est déjà la clé primaire. Elles servent de cible aux clés étrangères composites, qui garantissent
-- en base qu'une bibliothèque, un équipement, son historique et ses documents restent dans la même organisation.
-- ===========================================================================

-- ---------------------------------------------------------------------------
-- Contraintes
-- ---------------------------------------------------------------------------
ALTER TABLE "equipment_brands" ADD CONSTRAINT "equipment_brands_name_check"
  CHECK (length(btrim("name"::text)) BETWEEN 1 AND 100);
ALTER TABLE "libraries" ADD CONSTRAINT "libraries_name_check"
  CHECK (length(btrim("name"::text)) BETWEEN 1 AND 100);
ALTER TABLE "organization_member_permissions" ADD CONSTRAINT "organization_member_permissions_revoked_check"
  CHECK ("revoked_by" IS NULL OR "revoked_at" IS NOT NULL);

-- Un équipement a un type du catalogue OU un type personnalisé (exactement un)
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_type_check"
  CHECK (("equipment_type_id" IS NULL) <> ("custom_type_name" IS NULL));
-- Marque de la liste OU marque libre (ou aucune)
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_brand_check"
  CHECK ("brand_id" IS NULL OR "custom_brand_name" IS NULL);
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_texts_check"
  CHECK (
    ("custom_type_name" IS NULL OR length(btrim("custom_type_name")) > 0)
    AND ("custom_brand_name" IS NULL OR length(btrim("custom_brand_name")) > 0)
    AND ("name" IS NULL OR length(btrim("name")) > 0)
  );
-- Date d'achat approximative : précision obligatoire avec la date ; mois → le 1er ; année → le 1er janvier
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_purchase_date_check"
  CHECK (
    ("purchase_date" IS NULL) = ("purchase_date_precision" IS NULL)
    AND ("purchase_date_precision" IS DISTINCT FROM 'MONTH' OR extract(day FROM "purchase_date") = 1)
    AND ("purchase_date_precision" IS DISTINCT FROM 'YEAR'
         OR (extract(day FROM "purchase_date") = 1 AND extract(month FROM "purchase_date") = 1))
  );
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_warranty_check"
  CHECK ("warranty_end_date" IS NULL OR "warranty_status" = 'YES');
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_known_issues_check"
  CHECK ("known_issues" = 'YES' OR ("issue_frequency" IS NULL AND "replaced_parts" IS NULL));
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_power_check"
  CHECK ("power_kw" IS NULL OR "power_kw" > 0);
-- Caractéristiques : un objet ; vide pour un type personnalisé (pas de caractéristiques attendues)
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_attributes_check"
  CHECK (jsonb_typeof("attributes") = 'object' AND ("equipment_type_id" IS NOT NULL OR "attributes" = '{}'::jsonb));
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_version_check"
  CHECK ("version" >= 1);

ALTER TABLE "files" ADD CONSTRAINT "files_size_check"
  CHECK ("size_bytes" > 0 AND "size_bytes" <= 10485760);
ALTER TABLE "files" ADD CONSTRAINT "files_sha256_check"
  CHECK ("sha256" ~ '^[0-9a-f]{64}$');
ALTER TABLE "files" ADD CONSTRAINT "files_original_name_check"
  CHECK (length(btrim("original_name")) > 0);
ALTER TABLE "equipment_documents" ADD CONSTRAINT "equipment_documents_title_check"
  CHECK ("title" IS NULL OR length(btrim("title")) > 0);

-- La classe thermique d'un équipement typé est celle de son type (contrôlé aussi par l'API)
CREATE FUNCTION app.equipment_thermal_class_check() RETURNS trigger
  LANGUAGE plpgsql SET search_path = app, pg_temp
  AS $$
  BEGIN
    IF NEW.equipment_type_id IS NOT NULL AND NEW.thermal_class <> (
      SELECT c.thermal_class FROM app.equipment_types t
      JOIN app.equipment_categories c ON c.id = t.category_id
      WHERE t.id = NEW.equipment_type_id
    ) THEN
      RAISE EXCEPTION 'La classe thermique de l''équipement doit être celle de son type' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END
  $$;
CREATE TRIGGER equipment_thermal_class_check
  BEFORE INSERT OR UPDATE OF "equipment_type_id", "thermal_class" ON "equipment"
  FOR EACH ROW EXECUTE FUNCTION app.equipment_thermal_class_check();

-- ---------------------------------------------------------------------------
-- Droits de l'API (ADR 0006) : jamais de DELETE ; historique et fichiers en ajout seul
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON "equipment_brands", "equipment_brand_types", "organization_member_permissions",
  "libraries", "equipment", "equipment_documents" TO app_runtime;
GRANT SELECT, INSERT ON "equipment_events", "files" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007) : périmètre de l'organisation. Le détail (rôle, permissions déléguées,
-- établissements attribués) reste contrôlé par l'API. Marques : données de référence, sans RLS.
-- ---------------------------------------------------------------------------
ALTER TABLE "organization_member_permissions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY organization_member_permissions_member ON "organization_member_permissions" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "libraries" ENABLE ROW LEVEL SECURITY;
CREATE POLICY libraries_member ON "libraries" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "equipment" ENABLE ROW LEVEL SECURITY;
CREATE POLICY equipment_member ON "equipment" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "equipment_events" ENABLE ROW LEVEL SECURITY;
CREATE POLICY equipment_events_member ON "equipment_events" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "files" ENABLE ROW LEVEL SECURITY;
CREATE POLICY files_member ON "files" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "equipment_documents" ENABLE ROW LEVEL SECURITY;
CREATE POLICY equipment_documents_member ON "equipment_documents" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

-- ---------------------------------------------------------------------------
-- Permissions (catalogue : docs/architecture/securite.md). R11 (2026-12-02) : par défaut, seuls les propriétaires
-- gèrent les équipements ; ils peuvent déléguer equipment.manage à d'autres membres.
-- ---------------------------------------------------------------------------
INSERT INTO "permissions" ("code", "description") VALUES
  ('equipment.read', 'Consulter les bibliothèques et les équipements des établissements accessibles'),
  ('equipment.manage', 'Ajouter, modifier, déplacer et archiver des équipements (délégable par un propriétaire)'),
  ('library.manage', 'Créer et renommer les bibliothèques d''équipements')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
  ('CUSTOMER_OWNER', 'equipment.read'),
  ('CUSTOMER_OWNER', 'equipment.manage'),
  ('CUSTOMER_OWNER', 'library.manage'),
  ('CUSTOMER_MANAGER', 'equipment.read'),
  ('CUSTOMER_EMPLOYEE', 'equipment.read')
) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;

-- ---------------------------------------------------------------------------
-- Données de référence : catalogue de départ, marques et suggestions (générées, voir la PR)
-- ---------------------------------------------------------------------------
-- Catalogue de départ (F08) : sous-catégories et types courants en CHR ; modifiables et désactivables par l'administration
INSERT INTO "equipment_categories" ("parent_id", "thermal_class", "name", "position")
SELECT r."id", r."thermal_class", v."name", v."position"
FROM (VALUES
  ('Chaud', 'Cuisson', 0),
  ('Chaud', 'Laverie', 1),
  ('Chaud', 'Boissons chaudes', 2),
  ('Froid', 'Réfrigération', 0),
  ('Froid', 'Congélation', 1),
  ('Froid', 'Chambres froides', 2),
  ('Froid', 'Cellules et glace', 3),
  ('Froid', 'Groupes frigorifiques', 4)
) AS v("root", "name", "position")
JOIN "equipment_categories" r ON r."parent_id" IS NULL AND r."name" = v."root"
ON CONFLICT ("parent_id", "name") DO NOTHING;

INSERT INTO "equipment_types" ("category_id", "name")
SELECT c."id", v."name"
FROM (VALUES
  ('Chaud', 'Cuisson', 'Four mixte'),
  ('Chaud', 'Cuisson', 'Four à convection'),
  ('Chaud', 'Cuisson', 'Four à pizza'),
  ('Chaud', 'Cuisson', 'Four à micro-ondes'),
  ('Chaud', 'Cuisson', 'Friteuse'),
  ('Chaud', 'Cuisson', 'Plaque de cuisson'),
  ('Chaud', 'Cuisson', 'Plaque à induction'),
  ('Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Chaud', 'Cuisson', 'Plancha'),
  ('Chaud', 'Cuisson', 'Grill'),
  ('Chaud', 'Cuisson', 'Salamandre'),
  ('Chaud', 'Cuisson', 'Crêpière'),
  ('Chaud', 'Cuisson', 'Sauteuse basculante'),
  ('Chaud', 'Cuisson', 'Marmite'),
  ('Chaud', 'Cuisson', 'Cuiseur à pâtes'),
  ('Chaud', 'Cuisson', 'Bain-marie'),
  ('Chaud', 'Cuisson', 'Armoire de maintien au chaud'),
  ('Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Chaud', 'Laverie', 'Lave-vaisselle à avancement'),
  ('Chaud', 'Laverie', 'Lave-verres'),
  ('Chaud', 'Laverie', 'Lave-batterie'),
  ('Chaud', 'Boissons chaudes', 'Machine à café expresso'),
  ('Chaud', 'Boissons chaudes', 'Machine à café automatique'),
  ('Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Froid', 'Réfrigération', 'Table réfrigérée'),
  ('Froid', 'Réfrigération', 'Saladette'),
  ('Froid', 'Réfrigération', 'Vitrine réfrigérée'),
  ('Froid', 'Réfrigération', 'Arrière-bar réfrigéré'),
  ('Froid', 'Réfrigération', 'Cave à vin'),
  ('Froid', 'Congélation', 'Armoire de congélation'),
  ('Froid', 'Congélation', 'Congélateur coffre'),
  ('Froid', 'Congélation', 'Table de congélation'),
  ('Froid', 'Chambres froides', 'Chambre froide positive'),
  ('Froid', 'Chambres froides', 'Chambre froide négative'),
  ('Froid', 'Cellules et glace', 'Cellule de refroidissement rapide'),
  ('Froid', 'Cellules et glace', 'Machine à glaçons'),
  ('Froid', 'Groupes frigorifiques', 'Groupe frigorifique')
) AS v("root", "category", "name")
JOIN "equipment_categories" r ON r."parent_id" IS NULL AND r."name" = v."root"
JOIN "equipment_categories" c ON c."parent_id" = r."id" AND c."name" = v."category"
ON CONFLICT ("category_id", "name") DO NOTHING;

-- Marques d'équipement professionnel courantes en France (liste de départ, à enrichir par l'administration)
INSERT INTO "equipment_brands" ("name") VALUES
  ('Rational'),
  ('Unox'),
  ('Convotherm'),
  ('Lainox'),
  ('Giorik'),
  ('Bonnet'),
  ('Charvet'),
  ('Electrolux Professional'),
  ('Zanussi Professional'),
  ('Ambassade de Bourgogne'),
  ('Thirode'),
  ('Molteni'),
  ('Mareno'),
  ('Angelo Po'),
  ('Baron'),
  ('Tecnoinox'),
  ('Fagor Industrial'),
  ('Valentine'),
  ('Pitco'),
  ('Frymaster'),
  ('Henny Penny'),
  ('Bartscher'),
  ('Roller Grill'),
  ('Sofraca'),
  ('Casselin'),
  ('Krampouz'),
  ('Merrychef'),
  ('TurboChef'),
  ('Menumaster'),
  ('Pavailler'),
  ('Zanolli'),
  ('Moretti Forni'),
  ('Hobart'),
  ('Winterhalter'),
  ('Meiko'),
  ('Comenda'),
  ('Elettrobar'),
  ('Krupps'),
  ('Colged'),
  ('Sammic'),
  ('La Cimbali'),
  ('Faema'),
  ('Rancilio'),
  ('Nuova Simonelli'),
  ('La Marzocco'),
  ('Franke'),
  ('Schaerer'),
  ('WMF'),
  ('Foster'),
  ('Williams'),
  ('True'),
  ('Gram'),
  ('Liebherr'),
  ('Polar'),
  ('Tefcold'),
  ('Coldline'),
  ('Infrico'),
  ('Iarp'),
  ('Docriluc'),
  ('Hoshizaki'),
  ('Scotsman'),
  ('Brema'),
  ('ITV'),
  ('Friginox'),
  ('Irinox'),
  ('Hengel'),
  ('Bonnet Névé'),
  ('Dagard'),
  ('Isocab'),
  ('Viessmann'),
  ('Tecumseh'),
  ('Zanotti'),
  ('Rivacold')
ON CONFLICT ("name") DO NOTHING;

-- Types de produits proposés pour chaque marque (suggestions)
INSERT INTO "equipment_brand_types" ("brand_id", "equipment_type_id")
SELECT b."id", t."id"
FROM (VALUES
  ('Rational', 'Chaud', 'Cuisson', 'Four mixte'),
  ('Unox', 'Chaud', 'Cuisson', 'Four mixte'),
  ('Unox', 'Chaud', 'Cuisson', 'Four à convection'),
  ('Convotherm', 'Chaud', 'Cuisson', 'Four mixte'),
  ('Lainox', 'Chaud', 'Cuisson', 'Four mixte'),
  ('Giorik', 'Chaud', 'Cuisson', 'Four mixte'),
  ('Giorik', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Bonnet', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Bonnet', 'Chaud', 'Cuisson', 'Four mixte'),
  ('Bonnet', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Bonnet', 'Chaud', 'Cuisson', 'Plaque à induction'),
  ('Bonnet', 'Chaud', 'Cuisson', 'Sauteuse basculante'),
  ('Bonnet', 'Chaud', 'Cuisson', 'Marmite'),
  ('Charvet', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Charvet', 'Chaud', 'Cuisson', 'Plaque à induction'),
  ('Charvet', 'Chaud', 'Cuisson', 'Plancha'),
  ('Charvet', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Electrolux Professional', 'Chaud', 'Cuisson', 'Four mixte'),
  ('Electrolux Professional', 'Chaud', 'Cuisson', 'Four à convection'),
  ('Electrolux Professional', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Electrolux Professional', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Electrolux Professional', 'Chaud', 'Cuisson', 'Sauteuse basculante'),
  ('Electrolux Professional', 'Chaud', 'Cuisson', 'Marmite'),
  ('Electrolux Professional', 'Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Electrolux Professional', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Electrolux Professional', 'Chaud', 'Laverie', 'Lave-verres'),
  ('Electrolux Professional', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Electrolux Professional', 'Froid', 'Cellules et glace', 'Cellule de refroidissement rapide'),
  ('Zanussi Professional', 'Chaud', 'Cuisson', 'Four mixte'),
  ('Zanussi Professional', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Zanussi Professional', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Ambassade de Bourgogne', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Thirode', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Thirode', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Molteni', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Mareno', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Mareno', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Mareno', 'Chaud', 'Cuisson', 'Sauteuse basculante'),
  ('Mareno', 'Chaud', 'Cuisson', 'Marmite'),
  ('Angelo Po', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Angelo Po', 'Chaud', 'Cuisson', 'Four mixte'),
  ('Angelo Po', 'Chaud', 'Cuisson', 'Sauteuse basculante'),
  ('Angelo Po', 'Chaud', 'Cuisson', 'Marmite'),
  ('Baron', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Baron', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Tecnoinox', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Fagor Industrial', 'Chaud', 'Cuisson', 'Four mixte'),
  ('Fagor Industrial', 'Chaud', 'Cuisson', 'Piano de cuisson'),
  ('Fagor Industrial', 'Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Fagor Industrial', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Valentine', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Pitco', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Frymaster', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Henny Penny', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Bartscher', 'Chaud', 'Cuisson', 'Friteuse'),
  ('Bartscher', 'Chaud', 'Cuisson', 'Bain-marie'),
  ('Bartscher', 'Chaud', 'Cuisson', 'Plaque à induction'),
  ('Roller Grill', 'Chaud', 'Cuisson', 'Plancha'),
  ('Roller Grill', 'Chaud', 'Cuisson', 'Grill'),
  ('Roller Grill', 'Chaud', 'Cuisson', 'Salamandre'),
  ('Roller Grill', 'Chaud', 'Cuisson', 'Four à pizza'),
  ('Roller Grill', 'Chaud', 'Cuisson', 'Bain-marie'),
  ('Roller Grill', 'Chaud', 'Cuisson', 'Plaque de cuisson'),
  ('Sofraca', 'Chaud', 'Cuisson', 'Plancha'),
  ('Sofraca', 'Chaud', 'Cuisson', 'Grill'),
  ('Sofraca', 'Chaud', 'Cuisson', 'Salamandre'),
  ('Casselin', 'Chaud', 'Cuisson', 'Plancha'),
  ('Krampouz', 'Chaud', 'Cuisson', 'Crêpière'),
  ('Krampouz', 'Chaud', 'Cuisson', 'Plancha'),
  ('Merrychef', 'Chaud', 'Cuisson', 'Four à micro-ondes'),
  ('TurboChef', 'Chaud', 'Cuisson', 'Four à micro-ondes'),
  ('Menumaster', 'Chaud', 'Cuisson', 'Four à micro-ondes'),
  ('Pavailler', 'Chaud', 'Cuisson', 'Four à pizza'),
  ('Zanolli', 'Chaud', 'Cuisson', 'Four à pizza'),
  ('Moretti Forni', 'Chaud', 'Cuisson', 'Four à pizza'),
  ('Hobart', 'Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Hobart', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Hobart', 'Chaud', 'Laverie', 'Lave-vaisselle à avancement'),
  ('Hobart', 'Chaud', 'Laverie', 'Lave-verres'),
  ('Hobart', 'Chaud', 'Laverie', 'Lave-batterie'),
  ('Winterhalter', 'Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Winterhalter', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Winterhalter', 'Chaud', 'Laverie', 'Lave-vaisselle à avancement'),
  ('Winterhalter', 'Chaud', 'Laverie', 'Lave-verres'),
  ('Winterhalter', 'Chaud', 'Laverie', 'Lave-batterie'),
  ('Meiko', 'Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Meiko', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Meiko', 'Chaud', 'Laverie', 'Lave-vaisselle à avancement'),
  ('Meiko', 'Chaud', 'Laverie', 'Lave-verres'),
  ('Meiko', 'Chaud', 'Laverie', 'Lave-batterie'),
  ('Comenda', 'Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Comenda', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Comenda', 'Chaud', 'Laverie', 'Lave-vaisselle à avancement'),
  ('Elettrobar', 'Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Elettrobar', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Elettrobar', 'Chaud', 'Laverie', 'Lave-verres'),
  ('Krupps', 'Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Krupps', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Krupps', 'Chaud', 'Laverie', 'Lave-verres'),
  ('Colged', 'Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Colged', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Colged', 'Chaud', 'Laverie', 'Lave-verres'),
  ('Sammic', 'Chaud', 'Laverie', 'Lave-vaisselle frontal'),
  ('Sammic', 'Chaud', 'Laverie', 'Lave-vaisselle à capot'),
  ('Sammic', 'Chaud', 'Laverie', 'Lave-verres'),
  ('La Cimbali', 'Chaud', 'Boissons chaudes', 'Machine à café expresso'),
  ('Faema', 'Chaud', 'Boissons chaudes', 'Machine à café expresso'),
  ('Rancilio', 'Chaud', 'Boissons chaudes', 'Machine à café expresso'),
  ('Nuova Simonelli', 'Chaud', 'Boissons chaudes', 'Machine à café expresso'),
  ('La Marzocco', 'Chaud', 'Boissons chaudes', 'Machine à café expresso'),
  ('Franke', 'Chaud', 'Boissons chaudes', 'Machine à café automatique'),
  ('Schaerer', 'Chaud', 'Boissons chaudes', 'Machine à café automatique'),
  ('WMF', 'Chaud', 'Boissons chaudes', 'Machine à café automatique'),
  ('Foster', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Foster', 'Froid', 'Réfrigération', 'Table réfrigérée'),
  ('Foster', 'Froid', 'Congélation', 'Armoire de congélation'),
  ('Foster', 'Froid', 'Cellules et glace', 'Cellule de refroidissement rapide'),
  ('Williams', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Williams', 'Froid', 'Réfrigération', 'Table réfrigérée'),
  ('Williams', 'Froid', 'Congélation', 'Armoire de congélation'),
  ('True', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('True', 'Froid', 'Réfrigération', 'Table réfrigérée'),
  ('True', 'Froid', 'Réfrigération', 'Saladette'),
  ('True', 'Froid', 'Réfrigération', 'Arrière-bar réfrigéré'),
  ('Gram', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Gram', 'Froid', 'Réfrigération', 'Table réfrigérée'),
  ('Gram', 'Froid', 'Congélation', 'Armoire de congélation'),
  ('Liebherr', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Liebherr', 'Froid', 'Congélation', 'Armoire de congélation'),
  ('Liebherr', 'Froid', 'Réfrigération', 'Cave à vin'),
  ('Liebherr', 'Froid', 'Congélation', 'Congélateur coffre'),
  ('Polar', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Polar', 'Froid', 'Réfrigération', 'Table réfrigérée'),
  ('Polar', 'Froid', 'Congélation', 'Armoire de congélation'),
  ('Polar', 'Froid', 'Réfrigération', 'Arrière-bar réfrigéré'),
  ('Tefcold', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Tefcold', 'Froid', 'Réfrigération', 'Vitrine réfrigérée'),
  ('Tefcold', 'Froid', 'Congélation', 'Congélateur coffre'),
  ('Tefcold', 'Froid', 'Réfrigération', 'Arrière-bar réfrigéré'),
  ('Coldline', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Coldline', 'Froid', 'Réfrigération', 'Table réfrigérée'),
  ('Coldline', 'Froid', 'Cellules et glace', 'Cellule de refroidissement rapide'),
  ('Infrico', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Infrico', 'Froid', 'Réfrigération', 'Table réfrigérée'),
  ('Infrico', 'Froid', 'Réfrigération', 'Saladette'),
  ('Infrico', 'Froid', 'Réfrigération', 'Arrière-bar réfrigéré'),
  ('Iarp', 'Froid', 'Réfrigération', 'Vitrine réfrigérée'),
  ('Iarp', 'Froid', 'Congélation', 'Congélateur coffre'),
  ('Docriluc', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Docriluc', 'Froid', 'Réfrigération', 'Table réfrigérée'),
  ('Docriluc', 'Froid', 'Réfrigération', 'Saladette'),
  ('Hoshizaki', 'Froid', 'Cellules et glace', 'Machine à glaçons'),
  ('Hoshizaki', 'Froid', 'Réfrigération', 'Armoire réfrigérée'),
  ('Hoshizaki', 'Froid', 'Réfrigération', 'Table réfrigérée'),
  ('Scotsman', 'Froid', 'Cellules et glace', 'Machine à glaçons'),
  ('Brema', 'Froid', 'Cellules et glace', 'Machine à glaçons'),
  ('ITV', 'Froid', 'Cellules et glace', 'Machine à glaçons'),
  ('Friginox', 'Froid', 'Cellules et glace', 'Cellule de refroidissement rapide'),
  ('Irinox', 'Froid', 'Cellules et glace', 'Cellule de refroidissement rapide'),
  ('Hengel', 'Froid', 'Cellules et glace', 'Cellule de refroidissement rapide'),
  ('Bonnet Névé', 'Froid', 'Réfrigération', 'Vitrine réfrigérée'),
  ('Dagard', 'Froid', 'Chambres froides', 'Chambre froide positive'),
  ('Dagard', 'Froid', 'Chambres froides', 'Chambre froide négative'),
  ('Isocab', 'Froid', 'Chambres froides', 'Chambre froide positive'),
  ('Isocab', 'Froid', 'Chambres froides', 'Chambre froide négative'),
  ('Viessmann', 'Froid', 'Chambres froides', 'Chambre froide positive'),
  ('Viessmann', 'Froid', 'Chambres froides', 'Chambre froide négative'),
  ('Tecumseh', 'Froid', 'Groupes frigorifiques', 'Groupe frigorifique'),
  ('Zanotti', 'Froid', 'Groupes frigorifiques', 'Groupe frigorifique'),
  ('Rivacold', 'Froid', 'Groupes frigorifiques', 'Groupe frigorifique')
) AS v("brand", "root", "category", "type")
JOIN "equipment_brands" b ON b."name" = v."brand"
JOIN "equipment_categories" r ON r."parent_id" IS NULL AND r."name" = v."root"
JOIN "equipment_categories" c ON c."parent_id" = r."id" AND c."name" = v."category"
JOIN "equipment_types" t ON t."category_id" = c."id" AND t."name" = v."type"
ON CONFLICT ("brand_id", "equipment_type_id") DO NOTHING;
