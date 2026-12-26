import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { requestContext } from '../src/core/database/request-context.js';
import { RlsPool } from '../src/core/database/rls-pool.js';
import { verifyEmail } from './verify-email-helper.js';

/**
 * Row-Level Security (ADR 0007), vérifiée DIRECTEMENT en base avec le rôle de l'API (membre de app_runtime) :
 * même si un service oubliait un filtre, la base ne rendrait pas les données d'une autre organisation.
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Row-Level Security des organisations (e2e)',
  () => {
    let app: INestApplication<App>;
    let runtime: pg.Client;
    let owner: { id: string; auth: { Authorization: string } };
    let outsider: { id: string; auth: { Authorization: string } };
    let orgId: string;
    let establishmentId: string;

    const http = () => request(app.getHttpServer());

    async function register() {
      const legal = await http().get('/v1/legal-documents/current').expect(200);
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `rls.${randomUUID()}@example.com`,
          password: 'Mot de passe très solide 1!',
          first_name: 'Marie',
          last_name: 'Durand',
          accepted_legal_document_ids: (legal.body as { id: string }[]).map(
            (d) => d.id,
          ),
        })
        .expect(201);
      const body = res.body as { access_token: string; user: { id: string } };
      return {
        id: body.user.id,
        auth: { Authorization: `Bearer ${body.access_token}` },
      };
    }

    /** Requête en base en tant qu'utilisateur donné (paramètre posé comme le fait RlsPool), dans une transaction annulée. */
    async function asUser<T extends pg.QueryResultRow>(
      userId: string,
      sql: string,
      params: unknown[] = [],
    ) {
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          userId,
        ]);
        return await runtime.query<T>(sql, params);
      } finally {
        await runtime.query('ROLLBACK');
      }
    }

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();

      const url = new URL(process.env.DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      runtime = new pg.Client({ connectionString: url.toString() });
      await runtime.connect();

      owner = await register();
      outsider = await register();
      const org = await http()
        .post('/v1/organizations')
        .set(owner.auth)
        .send({ type: 'CUSTOMER', legal_name: 'Brasserie RLS' })
        .expect(201);
      orgId = (org.body as { id: string }).id;
      const est = await http()
        .post(`/v1/organizations/${orgId}/establishments`)
        .set(owner.auth)
        .send({
          name: 'Salle',
          address_line1: '1 rue',
          postal_code: '75001',
          city: 'Paris',
        })
        .expect(201);
      establishmentId = (est.body as { id: string }).id;
    });

    afterAll(async () => {
      await runtime.end();
      await app.close();
    });

    it('l’API se connecte avec un rôle soumis à la RLS (pas le propriétaire)', async () => {
      const res = await runtime.query<{ owner: boolean; bypass: boolean }>(
        `SELECT pg_has_role(current_user, 'app_runtime', 'MEMBER') AS owner,
              (SELECT rolbypassrls OR rolsuper FROM pg_roles WHERE rolname = current_user) AS bypass`,
      );
      expect(res.rows[0]).toEqual({ owner: true, bypass: false });
    });

    it('sans utilisateur, aucune ligne n’est visible', async () => {
      const res = await asUser(
        '',
        'SELECT count(*)::int AS n FROM app.organizations WHERE id = $1',
        [orgId],
      );
      expect(res.rows[0]).toEqual({ n: 0 });
    });

    it('le membre voit son organisation et son établissement, pas le non-membre', async () => {
      const sql =
        'SELECT count(*)::int AS n FROM app.organizations WHERE id = $1';
      expect((await asUser(owner.id, sql, [orgId])).rows[0]).toEqual({ n: 1 });
      expect((await asUser(outsider.id, sql, [orgId])).rows[0]).toEqual({
        n: 0,
      });

      const est =
        'SELECT count(*)::int AS n FROM app.establishments WHERE id = $1';
      expect((await asUser(owner.id, est, [establishmentId])).rows[0]).toEqual({
        n: 1,
      });
      expect(
        (await asUser(outsider.id, est, [establishmentId])).rows[0],
      ).toEqual({ n: 0 });

      const members =
        'SELECT count(*)::int AS n FROM app.organization_memberships WHERE organization_id = $1';
      expect((await asUser(outsider.id, members, [orgId])).rows[0]).toEqual({
        n: 0,
      });
    });

    it('un non-membre ne peut ni modifier l’organisation ni s’y ajouter', async () => {
      const update = await asUser(
        outsider.id,
        "UPDATE app.organizations SET legal_name = 'Piratée' WHERE id = $1",
        [orgId],
      );
      expect(update.rowCount).toBe(0);

      const role = await runtime.query<{ id: string }>(
        "SELECT id FROM app.roles WHERE code = 'CUSTOMER_OWNER'",
      );
      await expect(
        asUser(
          outsider.id,
          'INSERT INTO app.organization_memberships (organization_id, user_id, role_id) VALUES ($1, $2, $3)',
          [orgId, outsider.id, role.rows[0].id],
        ),
      ).rejects.toThrow(/row-level security/);
    });

    it('une connexion réutilisée ne garde jamais l’utilisateur de la requête précédente', async () => {
      const url = new URL(process.env.DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      const pool = new RlsPool({ connectionString: url.toString(), max: 1 });
      const setting = async () =>
        (
          await pool.query<{ v: string | null }>(
            "SELECT current_setting('app.user_id', true) AS v",
          )
        ).rows[0].v;
      try {
        expect(await requestContext.run({ userId: owner.id }, setting)).toBe(
          owner.id,
        );
        // Même connexion (pool d'une seule connexion), requête suivante sans utilisateur, puis avec un autre
        expect(await requestContext.run({}, setting)).toBe('');
        expect(await requestContext.run({ userId: outsider.id }, setting)).toBe(
          outsider.id,
        );
        // Hors de toute requête (tâche interne, script) : aucun utilisateur
        expect(await setting()).toBe('');
        // Transaction (pool.connect, comme Prisma) : même règle
        const client = await requestContext.run({ userId: owner.id }, () =>
          pool.connect(),
        );
        try {
          expect(
            (
              await client.query<{ v: string }>(
                "SELECT current_setting('app.user_id', true) AS v",
              )
            ).rows[0].v,
          ).toBe(owner.id);
        } finally {
          client.release();
        }
      } finally {
        await pool.end();
      }
    });

    it('l’API reste fonctionnelle à travers la RLS (création, invitation, acceptation)', async () => {
      const invitee = await register();
      const me = await http().get('/v1/me').set(invitee.auth).expect(200);
      const { email } = me.body as { email: string };
      const invitation = await http()
        .post(`/v1/organizations/${orgId}/invitations`)
        .set(owner.auth)
        .send({ email, role: 'CUSTOMER_EMPLOYEE' })
        .expect(201);
      const pending = await http()
        .get('/v1/me/invitations')
        .set(invitee.auth)
        .expect(200);
      expect((pending.body as { id: string }[]).map((i) => i.id)).toContain(
        (invitation.body as { id: string }).id,
      );
      await verifyEmail(app, email);
      await http()
        .post(
          `/v1/invitations/${(invitation.body as { id: string }).id}/accept`,
        )
        .set(invitee.auth)
        .expect(200);
      await http()
        .get(`/v1/organizations/${orgId}`)
        .set(invitee.auth)
        .expect(200);
    });
  },
);
