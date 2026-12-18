-- AlterTable
ALTER TABLE "establishments" ADD COLUMN     "access_photo_file_id" UUID;

-- CreateIndex
CREATE INDEX "establishments_access_photo_file_id_idx" ON "establishments"("access_photo_file_id");

-- AddForeignKey
ALTER TABLE "establishments" ADD CONSTRAINT "establishments_access_photo_file_id_organization_id_fkey" FOREIGN KEY ("access_photo_file_id", "organization_id") REFERENCES "files"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Complété à la main : lecture de la photo d'accès par le technicien affecté
-- ---------------------------------------------------------------------------
-- La photo est copiée (identifiant) dans la fiche figée de l'établissement à l'envoi de la demande,
-- comme les consignes d'accès : le technicien affecté lit ce fichier-là, jamais les autres du client.
CREATE FUNCTION app.assigned_access_photo_file_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT ("establishment_snapshot" ->> 'access_photo_file_id')::uuid FROM app.service_requests
    WHERE "establishment_snapshot" ->> 'access_photo_file_id' IS NOT NULL
      AND "id" IN (SELECT app.assigned_service_request_ids())
  $$;
REVOKE ALL ON FUNCTION app.assigned_access_photo_file_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.assigned_access_photo_file_ids() TO app_runtime;

CREATE POLICY files_assigned_access_photo ON "files" FOR SELECT
  USING ("id" IN (SELECT app.assigned_access_photo_file_ids()));
