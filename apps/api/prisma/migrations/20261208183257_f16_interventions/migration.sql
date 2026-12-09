-- F16 : intervention, compte rendu et clôture : code de démarrage d'une intervention planifiée, intervention
-- (compte rendu, pièces remplacées), photos avant / après, entrée vérifiée de l'historique, clôture de la demande.
-- Généré par « prisma migrate dev --create-only », puis complété à la main en fin de fichier.
-- CreateEnum
CREATE TYPE "intervention_status" AS ENUM ('STARTED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "intervention_photo_kind" AS ENUM ('BEFORE', 'AFTER');

-- AlterTable
ALTER TABLE "equipment_history_entries" ADD COLUMN     "intervention_id" UUID;

-- CreateTable
CREATE TABLE "quote_start_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "code" CHAR(6) NOT NULL,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "quote_start_codes_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "interventions" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "service_request_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "technician_user_id" UUID NOT NULL,
    "quote_id" UUID NOT NULL,
    "quote_version" INTEGER NOT NULL,
    "scheduled" BOOLEAN NOT NULL,
    "status" "intervention_status" NOT NULL DEFAULT 'STARTED',
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ(6),
    "work_done" VARCHAR(4000),
    "back_in_service" BOOLEAN,
    "remark" VARCHAR(1000),
    "replaced_parts" JSONB NOT NULL DEFAULT '[]',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "interventions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "intervention_photos" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "intervention_id" UUID NOT NULL,
    "technician_organization_id" UUID NOT NULL,
    "file_id" UUID NOT NULL,
    "kind" "intervention_photo_kind" NOT NULL,
    "archived_at" TIMESTAMPTZ(6),
    "created_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "intervention_photos_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "quote_start_codes_quote_id_key" ON "quote_start_codes"("quote_id");

-- CreateIndex
CREATE INDEX "quote_start_codes_organization_id_idx" ON "quote_start_codes"("organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "interventions_assignment_id_key" ON "interventions"("assignment_id");

-- CreateIndex
CREATE UNIQUE INDEX "interventions_quote_id_key" ON "interventions"("quote_id");

-- CreateIndex
CREATE INDEX "interventions_service_request_id_organization_id_idx" ON "interventions"("service_request_id", "organization_id");

-- CreateIndex
CREATE INDEX "interventions_organization_id_idx" ON "interventions"("organization_id");

-- CreateIndex
CREATE INDEX "interventions_technician_organization_id_idx" ON "interventions"("technician_organization_id");

-- CreateIndex
CREATE INDEX "interventions_technician_user_id_idx" ON "interventions"("technician_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "interventions_id_organization_id_key" ON "interventions"("id", "organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "interventions_id_organization_id_technician_organization_id_key" ON "interventions"("id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "interventions_assignment_id_organization_id_technician_orga_key" ON "interventions"("assignment_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "interventions_quote_id_organization_id_technician_organizat_key" ON "interventions"("quote_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE UNIQUE INDEX "intervention_photos_file_id_key" ON "intervention_photos"("file_id");

-- CreateIndex
CREATE INDEX "intervention_photos_intervention_id_organization_id_technic_idx" ON "intervention_photos"("intervention_id", "organization_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "intervention_photos_organization_id_idx" ON "intervention_photos"("organization_id");

-- CreateIndex
CREATE INDEX "intervention_photos_technician_organization_id_idx" ON "intervention_photos"("technician_organization_id");

-- CreateIndex
CREATE INDEX "intervention_photos_created_by_idx" ON "intervention_photos"("created_by");

-- CreateIndex
CREATE UNIQUE INDEX "intervention_photos_file_id_technician_organization_id_key" ON "intervention_photos"("file_id", "technician_organization_id");

-- CreateIndex
CREATE INDEX "equipment_history_entries_intervention_id_organization_id_idx" ON "equipment_history_entries"("intervention_id", "organization_id");

-- AddForeignKey
ALTER TABLE "equipment_history_entries" ADD CONSTRAINT "equipment_history_entries_intervention_id_organization_id_fkey" FOREIGN KEY ("intervention_id", "organization_id") REFERENCES "interventions"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "quote_start_codes" ADD CONSTRAINT "quote_start_codes_quote_id_fkey" FOREIGN KEY ("quote_id") REFERENCES "quotes"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_service_request_id_organization_id_fkey" FOREIGN KEY ("service_request_id", "organization_id") REFERENCES "service_requests"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_assignment_id_organization_id_technician_org_fkey" FOREIGN KEY ("assignment_id", "organization_id", "technician_organization_id") REFERENCES "assignments"("id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_quote_id_organization_id_technician_organiza_fkey" FOREIGN KEY ("quote_id", "organization_id", "technician_organization_id") REFERENCES "quotes"("id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "interventions" ADD CONSTRAINT "interventions_technician_user_id_fkey" FOREIGN KEY ("technician_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_photos" ADD CONSTRAINT "intervention_photos_intervention_id_organization_id_techni_fkey" FOREIGN KEY ("intervention_id", "organization_id", "technician_organization_id") REFERENCES "interventions"("id", "organization_id", "technician_organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_photos" ADD CONSTRAINT "intervention_photos_file_id_technician_organization_id_fkey" FOREIGN KEY ("file_id", "technician_organization_id") REFERENCES "files"("id", "organization_id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "intervention_photos" ADD CONSTRAINT "intervention_photos_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Ajouts manuels (non produits par Prisma)
-- ---------------------------------------------------------------------------

-- Une seule demande ouverte par équipement : la clôture (F16) libère l'équipement, comme l'annulation
DROP INDEX "service_requests_one_open_per_equipment";
CREATE UNIQUE INDEX "service_requests_one_open_per_equipment"
  ON "service_requests" ("equipment_id") WHERE "status" NOT IN ('CANCELLED', 'COMPLETED');

-- Affectation terminée (désistement, annulation) ou demande clôturée (F16) : date de fin renseignée
ALTER TABLE "assignments"
  DROP CONSTRAINT "assignments_ended_iff_ended_at",
  ADD CONSTRAINT "assignments_ended_iff_ended_at" CHECK (("status" <> 'ACTIVE') = ("ended_at" IS NOT NULL));

ALTER TABLE "quote_start_codes"
  ADD CONSTRAINT "quote_start_codes_code" CHECK ("code" ~ '^[0-9]{6}$'),
  ADD CONSTRAINT "quote_start_codes_attempts" CHECK ("failed_attempts" BETWEEN 0 AND 5),
  ADD CONSTRAINT "quote_start_codes_locked" CHECK (("failed_attempts" = 5) = ("locked_at" IS NOT NULL));

-- Fin déclarée = compte rendu complet ; texte jamais vide
ALTER TABLE "interventions"
  ADD CONSTRAINT "interventions_quote_version_positive" CHECK ("quote_version" >= 1),
  ADD CONSTRAINT "interventions_completion"
    CHECK (("status" = 'COMPLETED') = ("completed_at" IS NOT NULL)
       AND ("status" <> 'COMPLETED' OR ("work_done" IS NOT NULL AND "back_in_service" IS NOT NULL))),
  ADD CONSTRAINT "interventions_work_done_not_blank" CHECK ("work_done" IS NULL OR length(btrim("work_done")) > 0),
  ADD CONSTRAINT "interventions_remark_not_blank" CHECK ("remark" IS NULL OR length(btrim("remark")) > 0),
  ADD CONSTRAINT "interventions_replaced_parts_array" CHECK (jsonb_typeof("replaced_parts") = 'array');

-- ---------------------------------------------------------------------------
-- Droits de l'API (ADR 0006) : jamais de DELETE
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON "quote_start_codes", "interventions", "intervention_photos" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007)
-- ---------------------------------------------------------------------------
-- Code de démarrage : lu et écrit par l'organisation cliente seulement. Le technicien le saisit : la fonction
-- ci-dessous le compare et compte les erreurs, sans jamais le renvoyer.
ALTER TABLE "quote_start_codes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY quote_start_codes_customer ON "quote_start_codes" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids()));

-- Résultat : 'ok', 'invalid' (erreur comptée), 'locked' (5 erreurs : nouveau code à demander au restaurateur),
-- 'missing' (pas de code, ou devis hors de portée : technicien d'une autre organisation, affectation terminée).
CREATE FUNCTION app.check_quote_start_code(p_quote_id uuid, p_code text) RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    DECLARE
      v_row app.quote_start_codes%ROWTYPE;
    BEGIN
      SELECT c.* INTO v_row FROM app.quote_start_codes c
        JOIN app.quotes q ON q.id = c.quote_id
        JOIN app.assignments a ON a.id = q.assignment_id
       WHERE c.quote_id = p_quote_id
         AND a.status = 'ACTIVE'
         AND q.technician_organization_id IN (SELECT app.user_organization_ids())
       FOR UPDATE OF c;
      IF NOT FOUND THEN RETURN 'missing'; END IF;
      IF v_row.locked_at IS NOT NULL THEN RETURN 'locked'; END IF;
      IF v_row.code = p_code THEN RETURN 'ok'; END IF;
      UPDATE app.quote_start_codes
         SET failed_attempts = failed_attempts + 1,
             locked_at = CASE WHEN failed_attempts + 1 >= 5 THEN now() ELSE NULL END,
             updated_at = now()
       WHERE id = v_row.id;
      RETURN CASE WHEN v_row.failed_attempts + 1 >= 5 THEN 'locked' ELSE 'invalid' END;
    END
  $$;
REVOKE ALL ON FUNCTION app.check_quote_start_code(uuid, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.check_quote_start_code(uuid, text) TO app_runtime;

-- Interventions : lecture par les deux organisations ; création par le technicien d'une affectation active ;
-- compte rendu modifiable par le technicien tant que l'intervention n'est pas terminée (figé ensuite).
ALTER TABLE "interventions" ENABLE ROW LEVEL SECURITY;
CREATE POLICY interventions_member ON "interventions" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY interventions_technician_insert ON "interventions" FOR INSERT
  WITH CHECK ("technician_organization_id" IN (SELECT app.user_organization_ids())
          AND "service_request_id" IN (SELECT app.assigned_service_request_ids()));
CREATE POLICY interventions_technician_update ON "interventions" FOR UPDATE
  USING ("status" = 'STARTED' AND "technician_organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("technician_organization_id" IN (SELECT app.user_organization_ids()));

ALTER TABLE "intervention_photos" ENABLE ROW LEVEL SECURITY;
CREATE POLICY intervention_photos_member ON "intervention_photos" FOR SELECT
  USING ("organization_id" IN (SELECT app.user_organization_ids())
      OR "technician_organization_id" IN (SELECT app.user_organization_ids()));
CREATE POLICY intervention_photos_technician_insert ON "intervention_photos" FOR INSERT
  WITH CHECK ("technician_organization_id" IN (SELECT app.user_organization_ids())
          AND "intervention_id" IN (SELECT "id" FROM "interventions" WHERE "status" = 'STARTED'));
CREATE POLICY intervention_photos_technician_update ON "intervention_photos" FOR UPDATE
  USING ("technician_organization_id" IN (SELECT app.user_organization_ids())
     AND "intervention_id" IN (SELECT "id" FROM "interventions" WHERE "status" = 'STARTED'))
  WITH CHECK ("technician_organization_id" IN (SELECT app.user_organization_ids()));

-- Photos (fichiers de l'organisation du technicien) lues par l'organisation cliente de l'intervention.
-- L'analyse antivirus prévue par l'ADR 0008 avant ce partage entre organisations reste à faire.
CREATE FUNCTION app.customer_intervention_file_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT file_id FROM app.intervention_photos
    WHERE archived_at IS NULL AND organization_id IN (SELECT app.user_organization_ids())
  $$;
REVOKE ALL ON FUNCTION app.customer_intervention_file_ids() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.customer_intervention_file_ids() TO app_runtime;
CREATE POLICY files_intervention_customer ON "files" FOR SELECT
  USING ("id" IN (SELECT app.customer_intervention_file_ids()));

-- Clôture (contexte système « interventions », écrit par le technicien) : statut de la demande et son historique,
-- fin de l'affectation, entrée vérifiée de l'historique technique de l'équipement (organisation cliente).
CREATE POLICY service_requests_interventions ON "service_requests" FOR ALL
  USING (app.current_system() = 'interventions') WITH CHECK (app.current_system() = 'interventions');
CREATE POLICY service_request_status_history_interventions ON "service_request_status_history" FOR ALL
  USING (app.current_system() = 'interventions') WITH CHECK (app.current_system() = 'interventions');
CREATE POLICY assignments_interventions ON "assignments" FOR ALL
  USING (app.current_system() = 'interventions') WITH CHECK (app.current_system() = 'interventions');
CREATE POLICY equipment_history_entries_interventions ON "equipment_history_entries" FOR ALL
  USING (app.current_system() = 'interventions') WITH CHECK (app.current_system() = 'interventions');

-- ---------------------------------------------------------------------------
-- Permissions (catalogue : docs/architecture/securite.md)
-- ---------------------------------------------------------------------------
INSERT INTO "permissions" ("code", "description") VALUES
  ('intervention.read', 'Consulter l''intervention d''une demande : compte rendu, pièces remplacées, photos'),
  ('intervention.update', 'Démarrer l''intervention, remplir le compte rendu, ajouter des photos, clôturer la demande')
ON CONFLICT ("code") DO NOTHING;

INSERT INTO "role_permissions" ("role_id", "permission_id")
SELECT r."id", p."id"
FROM (VALUES
  ('TECHNICIAN_OWNER', 'intervention.update'),
  ('TECHNICIAN_MEMBER', 'intervention.update'),
  ('CUSTOMER_OWNER', 'intervention.read'),
  ('CUSTOMER_MANAGER', 'intervention.read'),
  ('CUSTOMER_EMPLOYEE', 'intervention.read')
) AS m("role_code", "permission_code")
JOIN "roles" r ON r."code" = m."role_code"
JOIN "permissions" p ON p."code" = m."permission_code"
ON CONFLICT ("role_id", "permission_id") DO NOTHING;
