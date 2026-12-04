-- AlterTable
ALTER TABLE "service_requests" ADD COLUMN     "currency" CHAR(3),
ADD COLUMN     "pricing_snapshot" JSONB,
ADD COLUMN     "travel_fee_cents" INTEGER;

-- CreateTable
CREATE TABLE "travel_fee_settings" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "version" INTEGER NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'EUR',
    "base_cents" INTEGER NOT NULL,
    "min_cents" INTEGER NOT NULL,
    "max_cents" INTEGER NOT NULL,
    "paris_coefficient" INTEGER NOT NULL,
    "inner_suburbs_coefficient" INTEGER NOT NULL,
    "outer_suburbs_coefficient" INTEGER NOT NULL,
    "urgent_coefficient" INTEGER NOT NULL,
    "normal_coefficient" INTEGER NOT NULL,
    "scheduled_coefficient" INTEGER NOT NULL,
    "created_by" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "travel_fee_settings_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "travel_fee_settings_version_key" ON "travel_fee_settings"("version");

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma)
-- ---------------------------------------------------------------------------

-- Frais d'une demande : montant, devise et détail du calcul ensemble (posés à l'envoi). Les demandes envoyées
-- avant F13 B n'en ont pas : pas de lien imposé avec submitted_at (compatibilité).
ALTER TABLE "service_requests"
  ADD CONSTRAINT "service_requests_travel_fee_complete"
    CHECK (("travel_fee_cents" IS NULL) = ("currency" IS NULL)
       AND ("travel_fee_cents" IS NULL) = ("pricing_snapshot" IS NULL)),
  ADD CONSTRAINT "service_requests_travel_fee_positive"
    CHECK ("travel_fee_cents" IS NULL OR "travel_fee_cents" >= 0),
  -- Plus de frais sur un brouillon : le tarif n'est figé qu'à l'envoi
  ADD CONSTRAINT "service_requests_draft_has_no_fee"
    CHECK ("status" <> 'DRAFT' OR "travel_fee_cents" IS NULL);

ALTER TABLE "travel_fee_settings"
  ADD CONSTRAINT "travel_fee_settings_version_positive" CHECK ("version" >= 1),
  ADD CONSTRAINT "travel_fee_settings_currency" CHECK ("currency" ~ '^[A-Z]{3}$'),
  ADD CONSTRAINT "travel_fee_settings_amounts"
    CHECK ("base_cents" > 0 AND "min_cents" > 0 AND "min_cents" <= "max_cents" AND "max_cents" <= 100000),
  ADD CONSTRAINT "travel_fee_settings_coefficients"
    CHECK ("paris_coefficient" BETWEEN 50 AND 300 AND "inner_suburbs_coefficient" BETWEEN 50 AND 300
       AND "outer_suburbs_coefficient" BETWEEN 50 AND 300 AND "urgent_coefficient" BETWEEN 50 AND 300
       AND "normal_coefficient" BETWEEN 50 AND 300 AND "scheduled_coefficient" BETWEEN 50 AND 300);

-- Barème de départ (décision du propriétaire, 2026-12-04 : zone x urgence, entre 35 et 70 euros).
-- 35 x 1,4 x 1,4 = 68,60 euros au plus avant bornage. Modifiable par l'administration (nouvelle version).
INSERT INTO "travel_fee_settings" ("version", "currency", "base_cents", "min_cents", "max_cents",
  "paris_coefficient", "inner_suburbs_coefficient", "outer_suburbs_coefficient",
  "urgent_coefficient", "normal_coefficient", "scheduled_coefficient")
VALUES (1, 'EUR', 3500, 3500, 7000, 100, 120, 140, 140, 100, 100);

-- Droits de l'API (ADR 0006) : barème en ajout seul (historique des versions), jamais de DELETE.
-- Données de référence lues par tous les clients : pas de RLS ; écriture réservée par l'API à admin:pricing.manage.
GRANT SELECT, INSERT ON "travel_fee_settings" TO app_runtime;

-- Permission des routes /v1/admin/travel-fees (SUPER_ADMIN la possède implicitement)
INSERT INTO "permissions" ("code", "description") VALUES
  ('admin:pricing.manage', 'Modifier le barème des frais de déplacement (zones, urgences, bornes)')
ON CONFLICT ("code") DO NOTHING;
