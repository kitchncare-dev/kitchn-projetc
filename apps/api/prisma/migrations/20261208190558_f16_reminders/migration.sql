-- F16, R22 (2026-12-08) : relance du technicien toutes les 3 h tant que l'intervention démarrée n'est pas terminée
-- (passage périodique du worker, contexte système « interventions »).
-- Généré par « prisma migrate dev --create-only », puis complété à la main en fin de fichier.

-- AlterTable
ALTER TABLE "interventions" ADD COLUMN     "last_reminder_at" TIMESTAMPTZ(6),
ADD COLUMN     "reminders_sent" INTEGER NOT NULL DEFAULT 0;

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma)
-- ---------------------------------------------------------------------------
ALTER TABLE "interventions"
  ADD CONSTRAINT "interventions_reminders" CHECK ("reminders_sent" >= 0 AND ("reminders_sent" = 0) = ("last_reminder_at" IS NULL));

-- Passage périodique des relances (worker, sans utilisateur) : lecture et mise à jour des interventions
CREATE POLICY interventions_system ON "interventions" FOR ALL
  USING (app.current_system() = 'interventions') WITH CHECK (app.current_system() = 'interventions');
