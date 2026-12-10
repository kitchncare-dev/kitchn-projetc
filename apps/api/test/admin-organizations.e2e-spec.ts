import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { enrollMfa } from './mfa-helper.js';

type Account = { id: string; auth: { Authorization: string } };

/** Back-office des organisations (F06, lot 2) : recherche, détail, suspension, réactivation. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Administration des organisations (e2e)',
  () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;
    let legalIds: string[];
    let admin: Account;
    let reader: Account;
    let owner: Account;
    let organizationId: string;
    let establishmentId: string;
    const marker = randomUUID().slice(0, 8);

    const http = () => request(app.getHttpServer());

    async function register(): Promise<Account> {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `admin-orgs.${randomUUID()}@example.com`,
          password: 'Mot de passe très solide 1!',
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
        auth: { Authorization: `Bearer ${body.access_token}` },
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
      owner = await register();
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdmin.id },
      });
      const readerRole = await prisma.client.role.create({
        data: { code: `E2E_ORG_READER_${marker}`, scope: 'PLATFORM' },
      });
      await http()
        .put(`/v1/admin/roles/${readerRole.id}/permissions`)
        .set(admin.auth)
        .send({ permission_codes: ['admin:organization.read'] })
        .expect(200);
      await http()
        .post(`/v1/admin/users/${reader.id}/roles`)
        .set(admin.auth)
        .send({ role_id: readerRole.id })
        .expect(201);

      const organization = await http()
        .post('/v1/organizations')
        .set(owner.auth)
        .send({
          type: 'CUSTOMER',
          legal_name: `Brasserie ${marker}`,
          city: 'Lyon',
        })
        .expect(201);
      organizationId = (organization.body as { id: string }).id;
      const establishment = await http()
        .post(`/v1/organizations/${organizationId}/establishments`)
        .set(owner.auth)
        .send({
          name: 'Salle principale',
          address_line1: '1 place Bellecour',
          postal_code: '69002',
          city: 'Lyon',
        })
        .expect(201);
      establishmentId = (establishment.body as { id: string }).id;
    });

    afterAll(async () => {
      await app.close();
    });

    it('réserve les routes aux permissions requises', async () => {
      await http().get('/v1/admin/organizations').expect(401);
      await http().get('/v1/admin/organizations').set(owner.auth).expect(403);
      await http().get('/v1/admin/organizations').set(reader.auth).expect(200);
      await http()
        .post(`/v1/admin/organizations/${organizationId}/suspend`)
        .set(reader.auth)
        .send({ reason: 'Test de droits' })
        .expect(403);
    });

    it('recherche par nom, et filtre par type et statut', async () => {
      const found = await http()
        .get('/v1/admin/organizations')
        .query({ q: `brasserie ${marker}` })
        .set(reader.auth)
        .expect(200);
      expect(found.body).toMatchObject({
        total: 1,
        items: [
          {
            id: organizationId,
            status: 'ACTIVE',
            suspended_at: null,
            created_by: owner.id,
          },
        ],
      });
      const technician = await http()
        .get('/v1/admin/organizations')
        .query({ q: marker, type: 'TECHNICIAN' })
        .set(reader.auth)
        .expect(200);
      expect((technician.body as { total: number }).total).toBe(0);
      await http()
        .get('/v1/admin/organizations')
        .query({ type: 'AUTRE' })
        .set(reader.auth)
        .expect(422);
    });

    it('détaille une organisation dont l’administrateur n’est pas membre', async () => {
      const res = await http()
        .get(`/v1/admin/organizations/${organizationId}`)
        .set(reader.auth)
        .expect(200);
      expect(res.body).toMatchObject({
        id: organizationId,
        members_total: 1,
        members: [{ user_id: owner.id, role: 'CUSTOMER_OWNER' }],
        establishments_total: 1,
        establishments: [{ id: establishmentId, name: 'Salle principale' }],
      });
      await http()
        .get(`/v1/admin/organizations/${randomUUID()}`)
        .set(reader.auth)
        .expect(404);
      // Les routes d'organisation restent fermées à qui n'en est pas membre
      await http()
        .get(`/v1/organizations/${organizationId}`)
        .set(reader.auth)
        .expect(404);
    });

    it('suspend : lecture seule pour les membres, audité avec motif', async () => {
      await http()
        .post(`/v1/admin/organizations/${organizationId}/suspend`)
        .set(admin.auth)
        .send({ reason: '  ' })
        .expect(422);
      const res = await http()
        .post(`/v1/admin/organizations/${organizationId}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Impayés répétés' })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'SUSPENDED',
        suspension_reason: 'Impayés répétés',
      });

      await http()
        .get(`/v1/organizations/${organizationId}`)
        .set(owner.auth)
        .expect(200);
      await http()
        .patch(`/v1/organizations/${organizationId}`)
        .set(owner.auth)
        .send({ legal_name: 'Nouveau nom' })
        .expect(403)
        .expect((r) =>
          expect((r.body as { code: string }).code).toBe(
            'organization_suspended',
          ),
        );
      await http()
        .post(`/v1/admin/organizations/${organizationId}/suspend`)
        .set(admin.auth)
        .send({ reason: 'Encore' })
        .expect(409);

      const audit = await http()
        .get('/v1/admin/audit-logs')
        .query({
          action: 'organization.suspended',
          organization_id: organizationId,
        })
        .set(admin.auth)
        .expect(200);
      expect(audit.body).toMatchObject({
        total: 1,
        items: [{ actor_user_id: admin.id, reason: 'Impayés répétés' }],
      });
    });

    it('réactive : les membres peuvent de nouveau écrire', async () => {
      const res = await http()
        .post(`/v1/admin/organizations/${organizationId}/reactivate`)
        .set(admin.auth)
        .send({ reason: 'Régularisation' })
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'ACTIVE',
        suspended_at: null,
        suspension_reason: null,
      });
      await http()
        .patch(`/v1/organizations/${organizationId}`)
        .set(owner.auth)
        .send({ legal_name: `Brasserie ${marker} SAS` })
        .expect(200);
      await http()
        .post(`/v1/admin/organizations/${organizationId}/reactivate`)
        .set(admin.auth)
        .send({ reason: 'Encore' })
        .expect(409);
    });
  },
);
