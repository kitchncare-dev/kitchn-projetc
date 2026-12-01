-- F01 : rôle de l'API, sans aucun droit de structure (ADR 0006).
-- Exécutée par l'utilisateur propriétaire « app » (Job my-api-migrate), dans le schéma « app ».
-- L'utilisateur IAM de l'API est rattaché à ce rôle par scripts/migrate.mjs (son nom dépend du projet).

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_runtime') THEN
    CREATE ROLE app_runtime NOLOGIN;
  END IF;
END
$$;

-- Accès au schéma, sans droit de création. Les droits sur chaque table sont donnés
-- explicitement par la migration qui crée la table.
GRANT USAGE ON SCHEMA app TO app_runtime;
REVOKE CREATE ON SCHEMA app FROM app_runtime;
