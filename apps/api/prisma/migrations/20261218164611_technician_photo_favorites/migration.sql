-- AlterTable
ALTER TABLE "technician_profiles" ADD COLUMN     "photo_file_id" UUID;

-- CreateTable
CREATE TABLE "favorite_technicians" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "technician_profile_id" UUID NOT NULL,
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "removed_at" TIMESTAMPTZ(6),
    "removed_by" UUID,

    CONSTRAINT "favorite_technicians_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "favorite_technicians_organization_id_idx" ON "favorite_technicians"("organization_id");

-- CreateIndex
CREATE INDEX "favorite_technicians_technician_profile_id_idx" ON "favorite_technicians"("technician_profile_id");

-- CreateIndex
CREATE INDEX "favorite_technicians_created_by_idx" ON "favorite_technicians"("created_by");

-- CreateIndex
CREATE INDEX "favorite_technicians_removed_by_idx" ON "favorite_technicians"("removed_by");

-- CreateIndex
CREATE INDEX "technician_profiles_photo_file_id_idx" ON "technician_profiles"("photo_file_id");

-- AddForeignKey
ALTER TABLE "technician_profiles" ADD CONSTRAINT "technician_profiles_photo_file_id_organization_id_fkey" FOREIGN KEY ("photo_file_id", "organization_id") REFERENCES "files"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorite_technicians" ADD CONSTRAINT "favorite_technicians_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorite_technicians" ADD CONSTRAINT "favorite_technicians_technician_profile_id_fkey" FOREIGN KEY ("technician_profile_id") REFERENCES "technician_profiles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorite_technicians" ADD CONSTRAINT "favorite_technicians_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "favorite_technicians" ADD CONSTRAINT "favorite_technicians_removed_by_fkey" FOREIGN KEY ("removed_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Complété à la main
-- ---------------------------------------------------------------------------
-- Un seul favori actif par technicien et par organisation (retrait logique, pas de DELETE)
CREATE UNIQUE INDEX "favorite_technicians_active_key" ON "favorite_technicians"("organization_id", "technician_profile_id")
  WHERE "removed_at" IS NULL;
ALTER TABLE "favorite_technicians" ADD CONSTRAINT "favorite_technicians_removed_check"
  CHECK (("removed_at" IS NULL) = ("removed_by" IS NULL));

-- Techniciens qui ont servi une organisation (affectation en cours ou terminée, jamais un désistement)
CREATE FUNCTION app.organization_technician_ids(org uuid) RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT DISTINCT technician_profile_id FROM app.assignments
    WHERE organization_id = org AND status IN ('ACTIVE', 'COMPLETED')
  $$;

-- Techniciens qui ont servi une organisation de l'utilisateur
CREATE FUNCTION app.client_technician_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT DISTINCT technician_profile_id FROM app.assignments
    WHERE organization_id IN (SELECT app.user_organization_ids()) AND status IN ('ACTIVE', 'COMPLETED')
  $$;

-- Photos de profil de ces techniciens (lecture du fichier par le restaurateur)
CREATE FUNCTION app.client_technician_photo_file_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT photo_file_id FROM app.technician_profiles
    WHERE photo_file_id IS NOT NULL AND id IN (SELECT app.client_technician_ids())
  $$;

-- Fiche d'un technicien vue par un restaurateur qu'il a servi : seulement ce qui s'affiche.
-- Lieu de départ : ville et code postal, et distance arrondie à un point donné ; jamais l'adresse ni la position.
CREATE FUNCTION app.client_technician_card(profile uuid, lat float8, lon float8)
  RETURNS TABLE (
    first_name varchar, last_name varchar, photo_file_id uuid, city varchar, postal_code varchar,
    distance_m integer, review_count integer, punctuality_avg numeric, competence_avg numeric
  )
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT u.first_name, u.last_name, p.photo_file_id, a.city, a.postal_code,
      CASE WHEN a.location IS NULL OR lat IS NULL OR lon IS NULL THEN NULL
        ELSE round(app.ST_Distance(a.location, app.ST_SetSRID(app.ST_MakePoint(lon, lat), 4326)::app.geography))::integer
      END,
      (SELECT count(*)::integer FROM app.service_request_reviews r WHERE r.technician_user_id = p.user_id),
      (SELECT round(avg(r.punctuality_rating), 1) FROM app.service_request_reviews r WHERE r.technician_user_id = p.user_id),
      (SELECT round(avg(r.competence_rating), 1) FROM app.service_request_reviews r WHERE r.technician_user_id = p.user_id)
    FROM app.technician_profiles p
    JOIN app.users u ON u.id = p.user_id
    LEFT JOIN app.technician_service_areas a ON a.technician_profile_id = p.id
    WHERE p.id = profile AND p.id IN (SELECT app.client_technician_ids())
  $$;

-- Avis reçus par ce technicien, tous clients confondus : notes, date et commentaire (masqué après modération),
-- sans l'auteur ni son organisation.
CREATE FUNCTION app.client_technician_reviews(profile uuid, lim integer)
  RETURNS TABLE (id uuid, created_at timestamptz, punctuality_rating smallint, competence_rating smallint, comment varchar)
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT r.id, r.created_at, r.punctuality_rating, r.competence_rating,
      CASE WHEN r.comment_hidden_at IS NULL THEN r.comment END
    FROM app.service_request_reviews r
    JOIN app.technician_profiles p ON p.user_id = r.technician_user_id
    WHERE p.id = profile AND p.id IN (SELECT app.client_technician_ids())
    ORDER BY r.created_at DESC, r.id DESC
    LIMIT least(greatest(lim, 0), 50)
  $$;

REVOKE ALL ON FUNCTION app.organization_technician_ids(uuid), app.client_technician_ids(),
  app.client_technician_photo_file_ids(), app.client_technician_card(uuid, float8, float8),
  app.client_technician_reviews(uuid, integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.organization_technician_ids(uuid), app.client_technician_ids(),
  app.client_technician_photo_file_ids(), app.client_technician_card(uuid, float8, float8),
  app.client_technician_reviews(uuid, integer) TO app_runtime;

CREATE POLICY files_client_technician_photo ON "files" FOR SELECT
  USING ("id" IN (SELECT app.client_technician_photo_file_ids()));

-- Droits (ADR 0006) : pas de DELETE, le retrait est logique
GRANT SELECT, INSERT, UPDATE ON "favorite_technicians" TO app_runtime;

-- RLS (ADR 0007) : membres de l'organisation cliente ; seulement un technicien qui l'a servie ;
-- lecture par la diffusion (première vague)
ALTER TABLE "favorite_technicians" ENABLE ROW LEVEL SECURITY;
CREATE POLICY favorite_technicians_member_select ON "favorite_technicians" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY favorite_technicians_member_insert ON "favorite_technicians" FOR INSERT
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids())
          AND "created_by" = app.current_user_id()
          AND "removed_at" IS NULL
          AND "technician_profile_id" IN (SELECT app.organization_technician_ids("organization_id")));
CREATE POLICY favorite_technicians_member_update ON "favorite_technicians" FOR UPDATE
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY favorite_technicians_dispatch ON "favorite_technicians" FOR SELECT
  USING (app.current_system() = 'dispatch');

-- Permission : gérer les techniciens favoris (les trois rôles clients, comme la création des demandes)
INSERT INTO "permissions" ("code", "description") VALUES
  ('technician.favorite', 'Ajouter ou retirer des techniciens favoris, prévenus en premier des demandes')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
  ('CUSTOMER_OWNER', 'technician.favorite'),
  ('CUSTOMER_MANAGER', 'technician.favorite'),
  ('CUSTOMER_EMPLOYEE', 'technician.favorite')
) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
