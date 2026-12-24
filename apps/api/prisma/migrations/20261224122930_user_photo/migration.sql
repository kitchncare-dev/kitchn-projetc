-- AlterTable
ALTER TABLE "users" ADD COLUMN     "photo_file_id" UUID;

-- CreateIndex
CREATE INDEX "users_photo_file_id_idx" ON "users"("photo_file_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_photo_file_id_fkey" FOREIGN KEY ("photo_file_id") REFERENCES "files"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Complété à la main : rien à ajouter
-- ---------------------------------------------------------------------------
-- Droits : app_runtime a déjà SELECT, INSERT, UPDATE sur users (f02_accounts_sessions). La table files garde ses
-- politiques : la photo n'est lisible que tant que la personne est membre de l'organisation où elle est rangée.
