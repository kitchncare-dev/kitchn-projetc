-- CreateEnum
CREATE TYPE "start_check_method" AS ENUM ('PRESENCE', 'CODE', 'IMMEDIATE');

-- AlterTable
ALTER TABLE "assignments" ADD COLUMN     "arrival_method" "start_check_method",
ADD COLUMN     "start_on_site_since" TIMESTAMPTZ(6),
ADD COLUMN     "start_presence_confirmed_at" TIMESTAMPTZ(6);

-- AlterTable
ALTER TABLE "interventions" ADD COLUMN     "start_method" "start_check_method";

-- CreateTable
CREATE TABLE "assignment_start_codes" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "organization_id" UUID NOT NULL,
    "assignment_id" UUID NOT NULL,
    "code" CHAR(4) NOT NULL,
    "failed_attempts" INTEGER NOT NULL DEFAULT 0,
    "locked_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "assignment_start_codes_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "assignment_start_codes_assignment_id_key" ON "assignment_start_codes"("assignment_id");

-- CreateIndex
CREATE INDEX "assignment_start_codes_organization_id_idx" ON "assignment_start_codes"("organization_id");

-- AddForeignKey
ALTER TABLE "assignment_start_codes" ADD CONSTRAINT "assignment_start_codes_assignment_id_fkey" FOREIGN KEY ("assignment_id") REFERENCES "assignments"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ===========================================================================
-- Ajouts manuels (non produits par Prisma)
-- ===========================================================================
-- Code de démarrage par affectation (4 chiffres) : arrivée sur place ou démarrage d'une intervention planifiée
-- validés par la présence de 10 minutes OU par ce code. Remplace quote_start_codes (6 chiffres, par devis), qui
-- n'est plus écrite ni lue ; sa suppression viendra dans une PR ultérieure (validation humaine).

ALTER TABLE "assignment_start_codes"
  ADD CONSTRAINT "assignment_start_codes_code" CHECK ("code" ~ '^[0-9]{4}$'),
  ADD CONSTRAINT "assignment_start_codes_attempts" CHECK ("failed_attempts" BETWEEN 0 AND 5),
  ADD CONSTRAINT "assignment_start_codes_locked" CHECK (("failed_attempts" = 5) = ("locked_at" IS NOT NULL));

-- Arrivée par code : pas de position, donc pas de distance (l'arrivée par la présence garde la sienne)
ALTER TABLE "assignments" DROP CONSTRAINT "assignments_arrival";
ALTER TABLE "assignments"
  ADD CONSTRAINT "assignments_arrival"
    CHECK (("arrived_at" IS NULL) = ("arrival_confirmed_at" IS NULL)
       AND ("arrival_distance_m" IS NULL OR "arrived_at" IS NOT NULL)
       AND ("arrived_at" IS NULL OR "arrival_method" = 'CODE' OR "arrival_distance_m" IS NOT NULL)
       AND ("arrival_accuracy_m" IS NULL OR "arrived_at" IS NOT NULL)
       AND ("arrival_confirmed_at" IS NULL OR "arrival_confirmed_at" >= "arrived_at"));

-- Méthode renseignée seulement une fois l'arrivée acquise ; présence du démarrage planifié après l'arrivée
ALTER TABLE "assignments"
  ADD CONSTRAINT "assignments_arrival_method" CHECK ("arrival_method" IS NULL OR "arrival_confirmed_at" IS NOT NULL),
  ADD CONSTRAINT "assignments_arrival_method_kind" CHECK ("arrival_method" IS NULL OR "arrival_method" <> 'IMMEDIATE'),
  ADD CONSTRAINT "assignments_start_presence"
    CHECK ("start_presence_confirmed_at" IS NULL OR "start_on_site_since" IS NOT NULL);

-- ---------------------------------------------------------------------------
-- Droits de l'API (ADR 0006) : jamais de DELETE
-- ---------------------------------------------------------------------------
GRANT SELECT, INSERT, UPDATE ON "assignment_start_codes" TO app_runtime;

-- ---------------------------------------------------------------------------
-- Row-Level Security (ADR 0007)
-- ---------------------------------------------------------------------------
-- Lu et renouvelé par l'organisation cliente seulement (affectation active de sa demande). Créé à l'acceptation,
-- dans le contexte « dispatch », par une insertion sans relecture. Le technicien ne le lit jamais : la fonction
-- ci-dessous le compare et compte les erreurs.
ALTER TABLE "assignment_start_codes" ENABLE ROW LEVEL SECURITY;
CREATE POLICY assignment_start_codes_customer ON "assignment_start_codes" FOR ALL
  USING ("organization_id" IN (SELECT app.user_organization_ids()))
  WITH CHECK ("organization_id" IN (SELECT app.user_organization_ids())
          AND "assignment_id" IN (SELECT "id" FROM "assignments" WHERE "status" = 'ACTIVE'));
CREATE POLICY assignment_start_codes_dispatch_insert ON "assignment_start_codes" FOR INSERT
  WITH CHECK (app.current_system() = 'dispatch');

-- Résultat : 'ok' (le code est aussitôt remplacé par p_next_code : usage unique), 'invalid' (erreur comptée),
-- 'locked' (5 erreurs : nouveau code à demander au restaurateur), 'missing' (pas de code, ou affectation hors de
-- portée : technicien d'une autre organisation, affectation terminée).
CREATE FUNCTION app.check_assignment_start_code(p_assignment_id uuid, p_code text, p_next_code text) RETURNS text
  LANGUAGE plpgsql VOLATILE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    DECLARE
      v_row app.assignment_start_codes%ROWTYPE;
    BEGIN
      SELECT c.* INTO v_row FROM app.assignment_start_codes c
        JOIN app.assignments a ON a.id = c.assignment_id
       WHERE c.assignment_id = p_assignment_id
         AND a.status = 'ACTIVE'
         AND a.technician_organization_id IN (SELECT app.user_organization_ids())
       FOR UPDATE OF c;
      IF NOT FOUND THEN RETURN 'missing'; END IF;
      IF v_row.locked_at IS NOT NULL THEN RETURN 'locked'; END IF;
      IF v_row.code = p_code THEN
        UPDATE app.assignment_start_codes
           SET code = p_next_code, failed_attempts = 0, locked_at = NULL, updated_at = now()
         WHERE id = v_row.id;
        RETURN 'ok';
      END IF;
      UPDATE app.assignment_start_codes
         SET failed_attempts = failed_attempts + 1,
             locked_at = CASE WHEN failed_attempts + 1 >= 5 THEN now() ELSE NULL END,
             updated_at = now()
       WHERE id = v_row.id;
      RETURN CASE WHEN v_row.failed_attempts + 1 >= 5 THEN 'locked' ELSE 'invalid' END;
    END
  $$;
REVOKE ALL ON FUNCTION app.check_assignment_start_code(uuid, text, text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.check_assignment_start_code(uuid, text, text) TO app_runtime;

-- ---------------------------------------------------------------------------
-- Données existantes
-- ---------------------------------------------------------------------------
UPDATE "assignments" SET "arrival_method" = 'PRESENCE' WHERE "arrival_confirmed_at" IS NOT NULL;
UPDATE "interventions" SET "start_method" = CASE WHEN "scheduled" THEN 'CODE' ELSE 'IMMEDIATE' END::"start_check_method";

-- Un code pour chaque affectation en cours (tirage aléatoire de gen_random_uuid, générateur cryptographique)
INSERT INTO "assignment_start_codes" ("organization_id", "assignment_id", "code")
SELECT a."organization_id", a."id",
       lpad(((('x' || substr(replace(gen_random_uuid()::text, '-', ''), 1, 8))::bit(32)::bigint % 10000))::text, 4, '0')
  FROM "assignments" a
 WHERE a."status" = 'ACTIVE';
