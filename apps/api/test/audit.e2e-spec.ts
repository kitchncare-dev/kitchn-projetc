import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { enrollMfa } from './mfa-helper.js';
import { verifyEmail } from './verify-email-helper.js';

type Account = {
  id: string;
  email: string;
  auth: { Authorization: string };
};

type AuditLogBody = {
  id: string;
  actor_user_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  organization_id: string | null;
  before: unknown;
  after: unknown;
  reason: string | null;
  request_id: string | null;
  created_at: string;
};

const PASSWORD = 'Mot de passe très solide 1!';

/** Journal d'audit (F05) : écritures par les modules, consultation par l'administration, RLS. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Journal d’audit (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let runtime: pg.Client;
  let legalIds: string[];
  let admin: Account;
  let member: Account;
  let platformRoleId: string;

  const http = () => request(app.getHttpServer());

  async function register(): Promise<Account> {
    const email = `audit.${randomUUID()}@example.com`;
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email,
        password: PASSWORD,
        first_name: 'Marie',
        last_name: 'Durand',
        accepted_legal_document_ids: legalIds,
      })
      .expect(201);
    const body = res.body as { access_token: string; user: { id: string } };
    // Second facteur activé dès l'inscription : exigé par les routes d'administration (F06)
    await enrollMfa(http, { Authorization: `Bearer ${body.access_token}` });
    return {
      id: body.user.id,
      email,
      auth: { Authorization: `Bearer ${body.access_token}` },
    };
  }

  async function logs(query: Record<string, string>) {
    const res = await http()
      .get('/v1/admin/audit-logs')
      .query(query)
      .set(admin.auth)
      .expect(200);
    return res.body as { items: AuditLogBody[]; total: number };
  }

  /** Requête en base avec le rôle de l'API (soumis à la RLS), en tant qu'utilisateur donné, puis annulée. */
  async function asUser<T extends pg.QueryResultRow>(
    userId: string,
    sql: string,
  ) {
    await runtime.query('BEGIN');
    try {
      await runtime.query("SELECT set_config('app.user_id', $1, true)", [
        userId,
      ]);
      return await runtime.query<T>(sql);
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
    prisma = app.get(PrismaService);

    const url = new URL(process.env.DATABASE_URL ?? '');
    url.searchParams.delete('schema');
    runtime = new pg.Client({ connectionString: url.toString() });
    await runtime.connect();

    const res = await http().get('/v1/legal-documents/current').expect(200);
    legalIds = (res.body as { id: string }[]).map((document) => document.id);

    admin = await register();
    member = await register();
    const superAdmin = await prisma.client.role.findUniqueOrThrow({
      where: { code: 'SUPER_ADMIN' },
    });
    // Amorçage, comme scripts/grant-role.mjs
    await prisma.client.userRole.create({
      data: { userId: admin.id, roleId: superAdmin.id },
    });
    platformRoleId = (
      await prisma.client.role.create({
        data: {
          code: `E2E_AUDIT_${randomUUID().slice(0, 8)}`,
          scope: 'PLATFORM',
        },
      })
    ).id;
  });

  afterAll(async () => {
    await runtime.end();
    await app.close();
  });

  it('réserve la consultation à admin:audit.read', async () => {
    await http().get('/v1/admin/audit-logs').expect(401);
    await http()
      .get('/v1/admin/audit-logs')
      .set(member.auth)
      .expect(403)
      .expect({ detail: 'Accès interdit', code: 'forbidden' });
    await http().get('/v1/admin/audit-logs').set(admin.auth).expect(200);
  });

  it('renvoie un X-Request-Id, repris tel quel s’il est fourni', async () => {
    const generated = await http().get('/health').expect(200);
    expect(generated.headers['x-request-id']).toMatch(/^[0-9a-f-]{36}$/);
    const given = await http()
      .get('/health')
      .set('X-Request-Id', 'trace-123')
      .expect(200);
    expect(given.headers['x-request-id']).toBe('trace-123');
  });

  it('audite l’attribution et le retrait d’un rôle plateforme, avec auteur et corrélation', async () => {
    const requestId = `audit-${randomUUID()}`;
    await http()
      .post(`/v1/admin/users/${member.id}/roles`)
      .set(admin.auth)
      .set('X-Request-Id', requestId)
      .send({ role_id: platformRoleId })
      .expect(201);
    // Idempotent : une seconde attribution n'écrit rien
    await http()
      .post(`/v1/admin/users/${member.id}/roles`)
      .set(admin.auth)
      .send({ role_id: platformRoleId })
      .expect(201);

    const granted = await logs({
      action: 'user_role.granted',
      resource_id: member.id,
    });
    expect(granted.total).toBe(1);
    expect(granted.items[0]).toMatchObject({
      actor_user_id: admin.id,
      resource_type: 'user',
      resource_id: member.id,
      organization_id: null,
      request_id: requestId,
    });

    await http()
      .delete(`/v1/admin/users/${member.id}/roles/${platformRoleId}`)
      .set(admin.auth)
      .expect(200);
    const revoked = await logs({
      action: 'user_role.revoked',
      resource_id: member.id,
    });
    expect(revoked.total).toBe(1);
    expect(revoked.items[0].actor_user_id).toBe(admin.id);
  });

  it('audite le changement des permissions d’un rôle (avant / après)', async () => {
    await http()
      .put(`/v1/admin/roles/${platformRoleId}/permissions`)
      .set(admin.auth)
      .send({ permission_codes: ['admin:audit.read'] })
      .expect(200);
    const page = await logs({
      action: 'role.permissions_updated',
      resource_id: platformRoleId,
    });
    expect(page.total).toBe(1);
    expect(page.items[0].before).toMatchObject({ permissions: [] });
    expect(page.items[0].after).toMatchObject({
      permissions: ['admin:audit.read'],
    });
  });

  it('audite les échecs de connexion d’un compte existant, sans jamais écrire le mot de passe', async () => {
    await http()
      .post('/v1/auth/login')
      .send({ email: member.email, password: 'mauvais mot de passe' })
      .expect(401);
    await http()
      .post('/v1/auth/login')
      .send({ email: `inconnu.${randomUUID()}@example.com`, password: 'x' })
      .expect(401);
    const page = await logs({
      action: 'auth.login_failed',
      resource_id: member.id,
    });
    expect(page.total).toBe(1);
    expect(page.items[0]).toMatchObject({
      actor_user_id: null,
      after: { reason: 'invalid_password' },
    });
    expect(JSON.stringify(page.items[0])).not.toContain('mauvais');
  });

  it('audite la connexion d’un administrateur, pas celle d’un compte sans rôle plateforme', async () => {
    await http()
      .post('/v1/auth/login')
      .send({ email: admin.email, password: PASSWORD })
      .expect(200);
    await http()
      .post('/v1/auth/login')
      .send({ email: member.email, password: PASSWORD })
      .expect(200);
    expect(
      (await logs({ action: 'auth.admin_login', resource_id: admin.id })).total,
    ).toBe(1);
    expect(
      (await logs({ action: 'auth.admin_login', resource_id: member.id }))
        .total,
    ).toBe(0);
  });

  it('audite les invitations et changements de membres, rattachés à l’organisation', async () => {
    const organization = await http()
      .post('/v1/organizations')
      .set(admin.auth)
      .send({ type: 'CUSTOMER', legal_name: 'Brasserie Audit' })
      .expect(201);
    const organizationId = (organization.body as { id: string }).id;
    const invitation = await http()
      .post(`/v1/organizations/${organizationId}/invitations`)
      .set(admin.auth)
      .send({ email: member.email, role: 'CUSTOMER_EMPLOYEE' })
      .expect(201);
    await verifyEmail(app, member.email);
    await http()
      .post(`/v1/invitations/${(invitation.body as { id: string }).id}/accept`)
      .set(member.auth)
      .expect(200);
    await http()
      .patch(`/v1/organizations/${organizationId}/members/${member.id}`)
      .set(admin.auth)
      .send({ role: 'CUSTOMER_MANAGER' })
      .expect(200);
    await http()
      .post(`/v1/organizations/${organizationId}/members/${member.id}/revoke`)
      .set(admin.auth)
      .expect(204);

    const page = await logs({ organization_id: organizationId });
    // Du plus récent au plus ancien
    expect(page.items.map((log) => log.action)).toEqual([
      'organization_member.revoked',
      'organization_member.role_changed',
      'organization_member.joined',
      'organization_member.invited',
    ]);
    const changed = page.items[1];
    expect(changed).toMatchObject({
      actor_user_id: admin.id,
      resource_id: member.id,
      before: { role: 'CUSTOMER_EMPLOYEE' },
      after: { role: 'CUSTOMER_MANAGER' },
    });
    expect(page.items[2].actor_user_id).toBe(member.id);
  });

  it('filtre par dates et pagine', async () => {
    const future = new Date(Date.now() + 60_000).toISOString();
    expect((await logs({ from: future })).total).toBe(0);
    const page = await logs({ actor_user_id: admin.id, limit: '1' });
    expect(page.items).toHaveLength(1);
    expect(page.total).toBeGreaterThan(1);
    await http()
      .get('/v1/admin/audit-logs')
      .query({ from: 'pas une date' })
      .set(admin.auth)
      .expect(422);
  });

  it('en base : lecture réservée aux administrateurs, ni modification ni suppression', async () => {
    const asMember = await asUser<{ count: string }>(
      member.id,
      'SELECT count(*) FROM app.audit_logs',
    );
    expect(asMember.rows[0].count).toBe('0');
    const anonymous = await asUser<{ count: string }>(
      '',
      'SELECT count(*) FROM app.audit_logs',
    );
    expect(anonymous.rows[0].count).toBe('0');
    const asAdmin = await asUser<{ count: string }>(
      admin.id,
      'SELECT count(*) FROM app.audit_logs',
    );
    expect(Number(asAdmin.rows[0].count)).toBeGreaterThan(0);

    await expect(
      asUser(admin.id, "UPDATE app.audit_logs SET reason = 'réécrit'"),
    ).rejects.toThrow(/permission denied/);
    await expect(
      asUser(admin.id, 'DELETE FROM app.audit_logs'),
    ).rejects.toThrow(/permission denied/);
  });
});
