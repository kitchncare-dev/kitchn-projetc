-- AlterTable
ALTER TABLE "equipment" ADD COLUMN     "plate_details" JSONB NOT NULL DEFAULT '[]';

-- Complété à la main. Droits et politiques RLS : ceux de la table "equipment", déjà en place.
ALTER TABLE "equipment" ADD CONSTRAINT "equipment_plate_details_check"
  CHECK (jsonb_typeof("plate_details") = 'array' AND jsonb_array_length("plate_details") <= 30);
