-- CreateEnum
CREATE TYPE "establishment_kind" AS ENUM ('RESTAURANT', 'BAR_CAFE', 'HOTEL', 'SCHOOL_CANTEEN', 'COMPANY_CANTEEN', 'HEALTHCARE_CANTEEN', 'DARK_KITCHEN', 'CATERER', 'BAKERY', 'OTHER');

-- AlterTable
ALTER TABLE "establishments" ADD COLUMN     "kind" "establishment_kind";

-- AlterTable
ALTER TABLE "notifications" ADD COLUMN     "deleted_at" TIMESTAMPTZ(6);

-- CreateIndex
CREATE INDEX "notifications_deleted_at_idx" ON "notifications"("deleted_at");

-- ---------------------------------------------------------------------------
-- Suppression des notifications (F12, décision du propriétaire du 2026-12-10) : le destinataire supprime une
-- notification (deleted_at, par la politique notifications_recipient existante) ; la tâche quotidienne efface
-- de la base celles supprimées depuis plus de 2 jours. app_runtime n'a toujours pas DELETE : l'effacement passe
-- par cette fonction, qui ne touche que des notifications déjà supprimées par leur destinataire.
-- ---------------------------------------------------------------------------
CREATE FUNCTION app.purge_deleted_notifications() RETURNS integer
  LANGUAGE sql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    WITH purged AS (
      DELETE FROM app.notifications
      WHERE deleted_at IS NOT NULL AND deleted_at < now() - interval '2 days'
      RETURNING 1
    )
    SELECT count(*)::integer FROM purged
  $$;
REVOKE ALL ON FUNCTION app.purge_deleted_notifications() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.purge_deleted_notifications() TO app_runtime;
