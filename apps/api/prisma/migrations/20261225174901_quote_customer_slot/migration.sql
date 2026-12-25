-- AlterTable
ALTER TABLE "quotes" ADD COLUMN     "customer_slot_ends_at" TIMESTAMPTZ(6),
ADD COLUMN     "customer_slot_starts_at" TIMESTAMPTZ(6);

-- Créneau proposé par le restaurateur : les deux heures ensemble, fin après le début. Droits et RLS : ceux de « quotes ».
ALTER TABLE "quotes"
  ADD CONSTRAINT "quotes_customer_slot_period" CHECK (
    ("customer_slot_starts_at" IS NULL) = ("customer_slot_ends_at" IS NULL)
    AND ("customer_slot_starts_at" IS NULL OR "customer_slot_ends_at" > "customer_slot_starts_at")
  );
