-- Row-Level Security des tables d'organisation (ADR 0007).
-- Créée vide par « npm run db:migration » (aucun changement de schéma Prisma), puis écrite à la main :
-- Prisma ne gère ni les fonctions ni les politiques.
--
-- Principe : l'API pose l'utilisateur de la requête dans le paramètre de session « app.user_id »
-- (pool RlsPool, apps/api/src/core/database/rls-pool.ts). Sans utilisateur : aucune ligne visible.
-- Le propriétaire « app » (migrations, scripts d'exploitation) n'est pas soumis à la RLS ;
-- le rôle app_runtime (l'API) l'est.

-- ---------------------------------------------------------------------------
-- Fonctions d'aide. SECURITY DEFINER : elles lisent les appartenances avec les droits du propriétaire,
-- ce qui évite qu'une politique sur organization_memberships dépende d'elle-même (récursion).
-- ---------------------------------------------------------------------------

CREATE FUNCTION app.current_user_id() RETURNS uuid
  LANGUAGE sql STABLE
  AS $$ SELECT NULLIF(current_setting('app.user_id', true), '')::uuid $$;

CREATE FUNCTION app.current_user_email() RETURNS app.citext
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$ SELECT email FROM app.users WHERE id = app.current_user_id() $$;

-- Organisations dont l'utilisateur est membre actif
CREATE FUNCTION app.user_organization_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT organization_id FROM app.organization_memberships
    WHERE user_id = app.current_user_id() AND revoked_at IS NULL
  $$;

-- Organisations où une invitation attend l'utilisateur (il doit pouvoir lire qui l'invite)
CREATE FUNCTION app.user_invited_organization_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT organization_id FROM app.organization_invitations
    WHERE email = app.current_user_email() AND status = 'PENDING' AND expires_at > now()
  $$;

-- Établissements des organisations de l'utilisateur
CREATE FUNCTION app.user_establishment_ids() RETURNS SETOF uuid
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT id FROM app.establishments
    WHERE organization_id IN (SELECT app.user_organization_ids())
  $$;

-- L'utilisateur peut-il entrer dans cette organisation ? (il l'a créée, ou une invitation l'y attend)
CREATE FUNCTION app.can_join_organization(org uuid) RETURNS boolean
  LANGUAGE sql STABLE SECURITY DEFINER SET search_path = app, pg_temp
  AS $$
    SELECT EXISTS (SELECT 1 FROM app.organizations WHERE id = org AND created_by = app.current_user_id())
        OR EXISTS (
          SELECT 1 FROM app.organization_invitations
          WHERE organization_id = org AND email = app.current_user_email()
            AND status = 'PENDING' AND expires_at > now()
        )
  $$;

REVOKE ALL ON FUNCTION app.current_user_id(), app.current_user_email(), app.user_organization_ids(),
  app.user_invited_organization_ids(), app.user_establishment_ids(), app.can_join_organization(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION app.current_user_id(), app.current_user_email(), app.user_organization_ids(),
  app.user_invited_organization_ids(), app.user_establishment_ids(), app.can_join_organization(uuid) TO app_runtime;

-- ---------------------------------------------------------------------------
-- organizations
-- ---------------------------------------------------------------------------
ALTER TABLE "organizations" ENABLE ROW LEVEL SECURITY;

-- Lecture : membres ; personne invitée (en attente) ; créateur, qui doit voir l'organisation qu'il vient
-- d'insérer (INSERT … RETURNING, avant son appartenance)
CREATE POLICY organizations_select ON "organizations" FOR SELECT
  USING (
    id IN (SELECT app.user_organization_ids())
    OR id IN (SELECT app.user_invited_organization_ids())
    OR created_by = app.current_user_id()
  );
CREATE POLICY organizations_insert ON "organizations" FOR INSERT
  WITH CHECK (created_by = app.current_user_id());
CREATE POLICY organizations_update ON "organizations" FOR UPDATE
  USING (id IN (SELECT app.user_organization_ids()))
  WITH CHECK (id IN (SELECT app.user_organization_ids()));

-- ---------------------------------------------------------------------------
-- organization_memberships
-- ---------------------------------------------------------------------------
ALTER TABLE "organization_memberships" ENABLE ROW LEVEL SECURITY;

CREATE POLICY memberships_select ON "organization_memberships" FOR SELECT
  USING (organization_id IN (SELECT app.user_organization_ids()) OR user_id = app.current_user_id());
-- Un membre ajoute quelqu'un, ou l'utilisateur entre lui-même (création de l'organisation, invitation)
CREATE POLICY memberships_insert ON "organization_memberships" FOR INSERT
  WITH CHECK (
    organization_id IN (SELECT app.user_organization_ids())
    OR (user_id = app.current_user_id() AND app.can_join_organization(organization_id))
  );
CREATE POLICY memberships_update ON "organization_memberships" FOR UPDATE
  USING (
    organization_id IN (SELECT app.user_organization_ids())
    OR (user_id = app.current_user_id() AND app.can_join_organization(organization_id))
  )
  WITH CHECK (
    organization_id IN (SELECT app.user_organization_ids())
    OR (user_id = app.current_user_id() AND app.can_join_organization(organization_id))
  );

-- ---------------------------------------------------------------------------
-- organization_invitations : visibles par les membres de l'organisation et par la personne invitée
-- ---------------------------------------------------------------------------
ALTER TABLE "organization_invitations" ENABLE ROW LEVEL SECURITY;

CREATE POLICY invitations_select ON "organization_invitations" FOR SELECT
  USING (organization_id IN (SELECT app.user_organization_ids()) OR email = app.current_user_email());
CREATE POLICY invitations_insert ON "organization_invitations" FOR INSERT
  WITH CHECK (organization_id IN (SELECT app.user_organization_ids()));
CREATE POLICY invitations_update ON "organization_invitations" FOR UPDATE
  USING (organization_id IN (SELECT app.user_organization_ids()) OR email = app.current_user_email())
  WITH CHECK (organization_id IN (SELECT app.user_organization_ids()) OR email = app.current_user_email());

-- ---------------------------------------------------------------------------
-- establishments et establishment_memberships
-- (l'accès fin « établissements attribués » reste contrôlé par l'API)
-- ---------------------------------------------------------------------------
ALTER TABLE "establishments" ENABLE ROW LEVEL SECURITY;

CREATE POLICY establishments_all ON "establishments" FOR ALL
  USING (organization_id IN (SELECT app.user_organization_ids()))
  WITH CHECK (organization_id IN (SELECT app.user_organization_ids()));

ALTER TABLE "establishment_memberships" ENABLE ROW LEVEL SECURITY;

CREATE POLICY establishment_memberships_all ON "establishment_memberships" FOR ALL
  USING (establishment_id IN (SELECT app.user_establishment_ids()))
  WITH CHECK (establishment_id IN (SELECT app.user_establishment_ids()));
