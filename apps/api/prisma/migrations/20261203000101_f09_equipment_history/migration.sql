-- CreateEnum
CREATE TYPE "history_source" AS ENUM ('DECLARED', 'VERIFIED');

-- CreateEnum
CREATE TYPE "history_entry_kind" AS ENUM ('BREAKDOWN', 'REPAIR', 'MAINTENANCE', 'PART_REPLACEMENT', 'OTHER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "equipment_event_type" ADD VALUE 'HISTORY_ENTRY_ADDED';
ALTER TYPE "equipment_event_type" ADD VALUE 'HISTORY_ENTRY_WITHDRAWN';

-- CreateTable
CREATE TABLE "equipment_history_entries" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "equipment_id" UUID NOT NULL,
    "source" "history_source" NOT NULL DEFAULT 'DECLARED',
    "kind" "history_entry_kind" NOT NULL,
    "occurred_on" DATE,
    "occurred_on_precision" "date_precision",
    "description" VARCHAR(2000) NOT NULL,
    "replaced_parts" VARCHAR(1000),
    "document_id" UUID,
    "withdrawn_at" TIMESTAMPTZ(6),
    "withdrawn_by" UUID,
    "withdrawal_reason" VARCHAR(500),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "equipment_history_entries_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "equipment_history_entries_equipment_id_organization_id_idx" ON "equipment_history_entries"("equipment_id", "organization_id");

-- CreateIndex
CREATE INDEX "equipment_history_entries_equipment_id_occurred_on_idx" ON "equipment_history_entries"("equipment_id", "occurred_on" DESC);

-- CreateIndex
CREATE INDEX "equipment_history_entries_organization_id_idx" ON "equipment_history_entries"("organization_id");

-- CreateIndex
CREATE INDEX "equipment_history_entries_document_id_idx" ON "equipment_history_entries"("document_id");

-- CreateIndex
CREATE INDEX "equipment_history_entries_created_by_idx" ON "equipment_history_entries"("created_by");

-- CreateIndex
CREATE INDEX "equipment_history_entries_withdrawn_by_idx" ON "equipment_history_entries"("withdrawn_by");

-- AddForeignKey
ALTER TABLE "equipment_history_entries" ADD CONSTRAINT "equipment_history_entries_equipment_id_organization_id_fkey" FOREIGN KEY ("equipment_id", "organization_id") REFERENCES "equipment"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_history_entries" ADD CONSTRAINT "equipment_history_entries_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "equipment_documents"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_history_entries" ADD CONSTRAINT "equipment_history_entries_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "equipment_history_entries" ADD CONSTRAINT "equipment_history_entries_withdrawn_by_fkey" FOREIGN KEY ("withdrawn_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Ajouts manuels (non produits par Prisma) : F09, historique technique des équipements
-- ===========================================================================

-- Date approximative : précision avec la date ; mois → le 1er ; année → le 1er janvier (comme la date d'achat)
ALTER TABLE "equipment_history_entries" ADD CONSTRAINT "equipment_history_entries_occurred_on_check"
  CHECK (
    ("occurred_on" IS NULL) = ("occurred_on_precision" IS NULL)
    AND ("occurred_on_precision" IS DISTINCT FROM 'MONTH' OR extract(day FROM "occurred_on") = 1)
    AND ("occurred_on_precision" IS DISTINCT FROM 'YEAR'
         OR (extract(day FROM "occurred_on") = 1 AND extract(month FROM "occurred_on") = 1))
  );
ALTER TABLE "equipment_history_entries" ADD CONSTRAINT "equipment_history_entries_texts_check"
  CHECK (
    length(btrim("description")) > 0
    AND ("replaced_parts" IS NULL OR length(btrim("replaced_parts")) > 0)
  );
-- Retrait : date et motif ensemble ; une entrée vérifiée ne se retire pas
ALTER TABLE "equipment_history_entries" ADD CONSTRAINT "equipment_history_entries_withdrawal_check"
  CHECK (
    ("withdrawn_at" IS NULL) = ("withdrawal_reason" IS NULL)
    AND ("withdrawn_by" IS NULL OR "withdrawn_at" IS NOT NULL)
    AND (length(btrim(coalesce("withdrawal_reason", 'x'))) > 0)
    AND ("source" = 'DECLARED' OR "withdrawn_at" IS NULL)
  );

-- Jamais réécrite : seule mise à jour permise, le retrait (une fois) d'une entrée déclarée.
-- Le document joint appartient au même équipement. (Contrôlé aussi par l'API.)
CREATE FUNCTION app.equipment_history_entries_guard() RETURNS trigger
  LANGUAGE plpgsql SET search_path = app, pg_temp
  AS $$
  BEGIN
    IF TG_OP = 'UPDATE' THEN
      IF OLD.withdrawn_at IS NOT NULL THEN
        RAISE EXCEPTION 'Une entrée retirée ne se modifie plus' USING ERRCODE = 'check_violation';
      END IF;
      IF (NEW.organization_id, NEW.equipment_id, NEW.source, NEW.kind, NEW.occurred_on, NEW.occurred_on_precision,
          NEW.description, NEW.replaced_parts, NEW.document_id, NEW.created_by, NEW.created_at)
         IS DISTINCT FROM
         (OLD.organization_id, OLD.equipment_id, OLD.source, OLD.kind, OLD.occurred_on, OLD.occurred_on_precision,
          OLD.description, OLD.replaced_parts, OLD.document_id, OLD.created_by, OLD.created_at) THEN
        RAISE EXCEPTION 'Une entrée de l''historique technique ne se réécrit pas (la retirer puis en déclarer une autre)'
          USING ERRCODE = 'check_violation';
      END IF;
    END IF;
    IF NEW.document_id IS NOT NULL AND NEW.equipment_id IS DISTINCT FROM (
      SELECT equipment_id FROM app.equipment_documents WHERE id = NEW.document_id
    ) THEN
      RAISE EXCEPTION 'Le document joint doit appartenir au même équipement' USING ERRCODE = 'check_violation';
    END IF;
    RETURN NEW;
  END
  $$;
CREATE TRIGGER equipment_history_entries_guard
  BEFORE INSERT OR UPDATE ON "equipment_history_entries"
  FOR EACH ROW EXECUTE FUNCTION app.equipment_history_entries_guard();

-- Droits de l'API (ADR 0006) : pas de DELETE ; UPDATE limité au retrait par le déclencheur
GRANT SELECT, INSERT, UPDATE ON "equipment_history_entries" TO app_runtime;

-- Row-Level Security (ADR 0007) : périmètre de l'organisation
ALTER TABLE "equipment_history_entries" ENABLE ROW LEVEL SECURITY;
CREATE POLICY equipment_history_entries_member ON "equipment_history_entries" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));
