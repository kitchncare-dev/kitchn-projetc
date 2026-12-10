import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { enrollMfa } from './mfa-helper.js';

type Auth = { Authorization: string };
type Appearance = { id: string; version: number; palette: string };

/** Apparence du site : palette commune à tous, lecture publique, modification par l'administration. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Apparence du site (e2e)',
  () => {
    let app: INestApplication<App>;
    let admin: Auth;
    let user: Auth;

    const http = () => request(app.getHttpServer());

    async function register(withMfa = false) {
      const legal = await http().get('/v1/legal-documents/current').expect(200);
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `appearance.${randomUUID()}@example.com`,
          password: 'Mot de passe très solide 1!',
          first_name: 'Léa',
          last_name: 'Bernard',
          accepted_legal_document_ids: (legal.body as { id: string }[]).map(
            (document) => document.id,
          ),
        })
        .expect(201);
      const body = res.body as { access_token: string; user: { id: string } };
      const auth = { Authorization: `Bearer ${body.access_token}` };
      if (withMfa) await enrollMfa(http, auth);
      return { id: body.user.id, auth };
    }

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      const prisma = app.get(PrismaService);

      user = (await register()).auth;
      const adminAccount = await register(true);
      admin = adminAccount.auth;
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: adminAccount.id, roleId: superAdmin.id },
      });
    });

    afterAll(async () => {
      await app.close();
    });

    it('lit la palette sans être connecté, sans détail de version', async () => {
      const res = await http().get('/v1/appearance').expect(200);
      expect(Object.keys(res.body as object)).toEqual(['palette']);
      expect(['cuivre', 'encre', 'inox']).toContain(
        (res.body as { palette: string }).palette,
      );
    });

    it('seule l’administration change la palette ; chaque changement est une version auditée, visible de tous', async () => {
      const current = (
        await http().get('/v1/admin/appearance').set(admin).expect(200)
      ).body as Appearance;
      await http().get('/v1/admin/appearance').set(user).expect(403);
      await http().get('/v1/admin/appearance').expect(401);
      await http()
        .put('/v1/admin/appearance')
        .set(user)
        .send({ palette: 'encre' })
        .expect(403);
      await http()
        .put('/v1/admin/appearance')
        .set(admin)
        .send({ palette: 'violet' })
        .expect(422);
      await http()
        .put('/v1/admin/appearance')
        .set(admin)
        .send({ palette: 'encre', extra: true })
        .expect(422);

      const next = current.palette === 'encre' ? 'inox' : 'encre';
      const saved = (
        await http()
          .put('/v1/admin/appearance')
          .set(admin)
          .send({ palette: next })
          .expect(200)
      ).body as Appearance;
      expect(saved.version).toBeGreaterThan(current.version);
      expect(saved.palette).toBe(next);
      // Tous les visiteurs voient la nouvelle palette
      expect(
        (await http().get('/v1/appearance').expect(200)).body as object,
      ).toEqual({ palette: next });

      const audit = (
        await http()
          .get('/v1/admin/audit-logs')
          .query({ action: 'appearance_settings.updated', limit: 100 })
          .set(admin)
          .expect(200)
      ).body as { items: { resource_id: string | null }[] };
      expect(audit.items.map((item) => item.resource_id)).toContain(saved.id);

      // Remet la palette d'origine (la base est partagée entre les fichiers de test)
      await http()
        .put('/v1/admin/appearance')
        .set(admin)
        .send({ palette: current.palette })
        .expect(200);
    });
  },
);
