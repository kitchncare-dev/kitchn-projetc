import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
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
  refreshToken: string;
  auth: { Authorization: string };
};

const PASSWORD = 'Mot de passe très solide 1!';

/** Back-office des comptes (F06) : recherche, détail, suspension, réactivation. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Administration des comptes (e2e)',
  () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;
    let legalIds: string[];
    let admin: Account;
    let reader: Account;
    let member: Account;
    let owner: Account;
    let organizationId: string;
    const marker = randomUUID().slice(0, 8);

    const http = () => request(app.getHttpServer());

    async function register(lastName = 'Durand'): Promise<Account> {
      const email = `admin-users.${marker}.${randomUUID()}@example.com`;
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email,
          password: PASSWORD,
          first_name: 'Marie',
          last_name: lastName,
          accepted_legal_document_ids: legalIds,
        })
        .expect(201);
      const body = res.body as {
        access_token: string;
        refresh_token: string;
        user: { id: string };
      };
      // Second facteur activé dès l'inscription : exigé par les routes d'administration (F06)
      await enrollMfa(http, { Authorization: `Bearer ${body.access_token}` });
      return {
        id: body.user.id,
        email,
        refreshToken: body.refresh_token,
        auth: { Authorization: `Bearer ${body.access_token}` },
      };
    }

    async function auditCount(action: string, userId: string) {
      const res = await http()
        .get('/v1/admin/audit-logs')
        .query({ action, resource_id: userId })
        .set(admin.auth)
        .expect(200);
      return res.body as {
        total: number;
        items: { reason: string; actor_user_id: string; after: unknown }[];
      };
    }

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      prisma = app.get(PrismaService);
      const res = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (res.body as { id: string }[]).map((document) => document.id);

      admin = await register();
      reader = await register();
      member = await register(`Membre${marker}`);
      owner = await register();
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdmin.id },
      });
      // Rôle de lecture seule : admin:user.read sans admin:user.suspend
      const readerRole = await prisma.client.role.create({
        data: { code: `E2E_READER_${marker}`, scope: 'PLATFORM' },
      });
      await http()
        .put(`/v1/admin/roles/${readerRole.id}/permissions`)
        .set(admin.auth)
        .send({ permission_codes: ['admin:user.read'] })
        .expect(200);
      await http()
        .post(`/v1/admin/users/${reader.id}/roles`)
        .set(admin.auth)
        .send({ role_id: readerRole.id })
        .expect(201);

      // Le membre appartient à une organisation dont l'administrateur n'est pas membre
      const organization = await http()
        .post('/v1/organizations')
        .set(owner.auth)
        .send({ type: 'CUSTOMER', legal_name: `Bistrot ${marker}` })
        .expect(201);
      organizationId = (organization.body as { id: string }).id;
      const invitation = await http()
        .post(`/v1/organizations/${organizationId}/invitations`)
        .set(owner.auth)
        .send({ email: member.email, role: 'CUSTOMER_EMPLOYEE' })
        .expect(201);
      await verifyEmail(app, member.email);
      await http()
        .post(
          `/v1/invitations/${(invitation.body as { id: string }).id}/accept`,
        )
        .set(member.auth)
        .expect(200);
    });

    afterAll(async () => {
      await app.close();
    });

    it('réserve les routes aux permissions requises', async () => {
      await http().get('/v1/admin/users').expect(401);
      await http().get('/v1/admin/users').set(member.auth).expect(403);
      await http().get('/v1/admin/users').set(reader.auth).expect(200);
      await http()
        .post(`/v1/admin/users/${member.id}/suspend`)
        .set(reader.auth)
        .send({ reason: 'Test de droits' })
        .expect(403);
    });

    it('recherche par nom ou adresse, et par statut', async () => {
      const res = await http()
        .get('/v1/admin/users')
        .query({ q: `membre${marker}` })
        .set(reader.auth)
        .expect(200);
      const body = res.body as {
        items: {
          id: string;
          password_hash?: string;
          last_activity_at: string;
        }[];
        total: number;
      };
      expect(body.total).toBe(1);
      expect(body.items[0].id).toBe(member.id);
      expect(body.items[0]).not.toHaveProperty('password_hash');
      // Dernière activité : dernier usage d'une session (ici, l'inscription qui a ouvert la session)
      expect(Date.parse(body.items[0].last_activity_at)).toBeGreaterThan(
        Date.now() - 10 * 60_000,
      );

      const byEmail = await http()
        .get('/v1/admin/users')
        .query({ q: `admin-users.${marker}`, limit: '2' })
        .set(reader.auth)
        .expect(200);
      expect((byEmail.body as { total: number }).total).toBe(4);
      expect((byEmail.body as { items: unknown[] }).items).toHaveLength(2);

      const suspended = await http()
        .get('/v1/admin/users')
        .query({ q: `admin-users.${marker}`, status: 'SUSPENDED' })
        .set(reader.auth)
        .expect(200);
      expect((suspended.body as { total: number }).total).toBe(0);
      await http()
        .get('/v1/admin/users')
        .query({ status: 'INCONNU' })
        .set(reader.auth)
        .expect(422);
    });

    it('détaille un compte : organisations (hors de son propre périmètre), rôles, sessions', async () => {
      const res = await http()
        .get(`/v1/admin/users/${member.id}`)
        .set(reader.auth)
        .expect(200);
      expect(res.body).toMatchObject({
        id: member.id,
        status: 'ACTIVE',
        suspended_at: null,
        platform_roles: [],
        organizations: [
          {
            organization_id: organizationId,
            legal_name: `Bistrot ${marker}`,
            role: 'CUSTOMER_EMPLOYEE',
          },
        ],
      });
      const detail = res.body as {
        sessions: { last_used_at: string }[];
        last_activity_at: string;
      };
      expect(detail.sessions).toHaveLength(1);
      expect(detail.last_activity_at).toBe(detail.sessions[0].last_used_at);
      await http()
        .get(`/v1/admin/users/${randomUUID()}`)
        .set(reader.auth)
        .expect(404);
      // Un membre ordinaire ne voit toujours pas l'organisation d'un autre
      await http()
        .get(`/v1/organizations/${organizationId}`)
        .set(reader.auth)
        .expect(404);
    });

    it('exige un motif et refuse l’auto-suspension', async () => {
      await http()
        .post(`/v1/admin/users/${member.id}/suspend`)
        .set(admin.auth)
        .send({})
        .expect(422);
      await http()
        .post(`/v1/admin/users/${member.id}/suspend`)
        .set(admin.auth)
        .send({ reason: '   ' })
        .expect(422);
      await http()
        .post(`/v1/admin/users/${admin.id}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Essai sur soi-même' })
        .expect(409)
        .expect((res) =>
          expect((res.body as { code: string }).code).toBe(
            'cannot_suspend_self',
          ),
        );
    });

    it('suspend : sessions fermées immédiatement, connexion refusée, audité avec motif', async () => {
      const res = await http()
        .post(`/v1/admin/users/${member.id}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Fraude signalée' })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'SUSPENDED',
        suspension_reason: 'Fraude signalée',
        sessions: [],
      });

      await http().get('/v1/me').set(member.auth).expect(401);
      await http()
        .post('/v1/auth/refresh')
        .send({ refresh_token: member.refreshToken })
        .expect(401);
      await http()
        .post('/v1/auth/login')
        .send({ email: member.email, password: PASSWORD })
        .expect(403);
      await http()
        .post(`/v1/admin/users/${member.id}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Deuxième fois' })
        .expect(409);

      const audit = await auditCount('user.suspended', member.id);
      expect(audit.total).toBe(1);
      expect(audit.items[0]).toMatchObject({
        reason: 'Fraude signalée',
        actor_user_id: admin.id,
        after: { status: 'SUSPENDED', revoked_sessions: 1 },
      });
    });

    it('réactive : la personne se reconnecte, audité avec motif', async () => {
      const res = await http()
        .post(`/v1/admin/users/${member.id}/reactivate`)
        .set(admin.auth)
        .send({ reason: 'Erreur de signalement' })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'ACTIVE',
        suspended_at: null,
        suspension_reason: null,
      });
      await http()
        .post('/v1/auth/login')
        .send({ email: member.email, password: PASSWORD })
        .expect(200);
      await http()
        .post(`/v1/admin/users/${member.id}/reactivate`)
        .set(admin.auth)
        .send({ reason: 'Encore' })
        .expect(409);
      const audit = await auditCount('user.reactivated', member.id);
      expect(audit.total).toBe(1);
      expect(audit.items[0].reason).toBe('Erreur de signalement');
    });
  },
);
