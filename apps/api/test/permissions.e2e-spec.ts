import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';

/** GET /v1/me/permissions sur une vraie base (DATABASE_URL). Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Permissions de l’utilisateur connecté (e2e)',
  () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;
    let legalIds: string[];

    const http = () => request(app.getHttpServer());

    async function register() {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `perm.${randomUUID()}@example.com`,
          password: 'Mot de passe très solide 1!',
          first_name: 'Marie',
          last_name: 'Durand',
          accepted_legal_document_ids: legalIds,
          device: { name: 'Test', type: 'WEB' },
        })
        .expect(201);
      const body = res.body as {
        access_token: string;
        user: { id: string };
      };
      return {
        id: body.user.id,
        bearer: { Authorization: `Bearer ${body.access_token}` },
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
    });

    afterAll(async () => {
      await app.close();
    });

    it('refuse l’accès sans jeton', async () => {
      await http().get('/v1/me/permissions').expect(401);
    });

    it('renvoie des listes vides pour un utilisateur sans rôle', async () => {
      const user = await register();
      const res = await http()
        .get('/v1/me/permissions')
        .set(user.bearer)
        .expect(200);
      expect(res.body).toEqual({
        platform: { roles: [], permissions: [] },
        organizations: [],
      });
    });

    it('renvoie les permissions du rôle attribué, sans celles d’un autre utilisateur', async () => {
      const admin = await register();
      const other = await register();
      const role = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: role.id },
      });

      const adminRes = await http()
        .get('/v1/me/permissions')
        .set(admin.bearer)
        .expect(200);
      expect(adminRes.body).toEqual({
        platform: { roles: ['SUPER_ADMIN'], permissions: ['admin:role.read'] },
        organizations: [],
      });

      const otherRes = await http()
        .get('/v1/me/permissions')
        .set(other.bearer)
        .expect(200);
      expect(otherRes.body.platform).toEqual({ roles: [], permissions: [] });
    });
  },
);
