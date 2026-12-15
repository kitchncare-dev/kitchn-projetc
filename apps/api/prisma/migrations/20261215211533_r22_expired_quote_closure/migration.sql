-- Migration sans changement de schéma : politiques de lecture seulement.
-- ---------------------------------------------------------------------------
-- R22 (décision du propriétaire du 2026-12-15) : un devis expiré clôture la demande pour de bon. Le passage
-- périodique (worker, sans utilisateur) clôt la demande dans le contexte système « interventions » ; il lit pour
-- cela le devis expiré et le constat du diagnostic, qui entre dans l'historique de l'équipement. Lecture seule :
-- le statut du devis reste écrit dans le contexte « quotes ».
-- ---------------------------------------------------------------------------
CREATE POLICY quotes_interventions_read ON "quotes" FOR SELECT
  USING (app.current_system() = 'interventions');
CREATE POLICY diagnostic_reports_interventions_read ON "diagnostic_reports" FOR SELECT
  USING (app.current_system() = 'interventions');
