import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { enrollMfa } from './mfa-helper.js';

/** Administration des rôles (F03) et garde de permissions, sur une vraie base. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Administration des rôles (e2e)',
  () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;
    let legalIds: string[];
    let superAdminRoleId: string;
    let supportRoleId: string;
    let admin: { id: string; auth: { Authorization: string } };
    let member: { id: string; auth: { Authorization: string } };

    const http = () => request(app.getHttpServer());

    async function register() {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `roles.${randomUUID()}@example.com`,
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

      superAdminRoleId = (
        await prisma.client.role.findUniqueOrThrow({
          where: { code: 'SUPER_ADMIN' },
        })
      ).id;
      // Rôle plateforme de test, sans permission au départ
      supportRoleId = (
        await prisma.client.role.create({
          data: {
            code: `E2E_SUPPORT_${randomUUID().slice(0, 8)}`,
            scope: 'PLATFORM',
          },
        })
      ).id;

      admin = await register();
      member = await register();
      // Amorçage, comme scripts/grant-role.mjs : le premier super-administrateur est posé en base
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdminRoleId },
      });
    });

    afterAll(async () => {
      await app.close();
    });

    it('réserve les routes d’administration aux permissions requises', async () => {
      await http().get('/v1/admin/roles').expect(401);
      await http()
        .get('/v1/admin/roles')
        .set(member.auth)
        .expect(403)
        .expect({ detail: 'Accès interdit', code: 'forbidden' });
      const res = await http()
        .get('/v1/admin/roles')
        .set(admin.auth)
        .expect(200);
      const superAdmin = (
        res.body as { code: string; all_permissions: boolean }[]
      ).find((role) => role.code === 'SUPER_ADMIN');
      expect(superAdmin?.all_permissions).toBe(true);
    });

    it('liste les permissions, dont celles de l’administration des rôles', async () => {
      const res = await http()
        .get('/v1/admin/permissions')
        .set(admin.auth)
        .expect(200);
      const codes = (res.body as { code: string }[]).map(
        (permission) => permission.code,
      );
      expect(codes).toEqual(
        expect.arrayContaining([
          'admin:role.read',
          'admin:role.update',
          'admin:role.assign',
        ]),
      );
    });

    it('définit les permissions d’un rôle, sans toucher à SUPER_ADMIN', async () => {
      const res = await http()
        .put(`/v1/admin/roles/${supportRoleId}/permissions`)
        .set(admin.auth)
        .send({ permission_codes: ['admin:role.read'] })
        .expect(200);
      expect(res.body.permissions).toEqual(['admin:role.read']);

      await http()
        .put(`/v1/admin/roles/${supportRoleId}/permissions`)
        .set(admin.auth)
        .send({ permission_codes: ['admin:inconnue.read'] })
        .expect(422)
        .expect((r) => expect(r.body.code).toBe('unknown_permission'));
      await http()
        .put(`/v1/admin/roles/${superAdminRoleId}/permissions`)
        .set(admin.auth)
        .send({ permission_codes: [] })
        .expect(409)
        .expect((r) => expect(r.body.code).toBe('role_not_editable'));
    });

    it('attribue puis retire un rôle : les droits suivent immédiatement', async () => {
      await http()
        .put(`/v1/admin/roles/${supportRoleId}/permissions`)
        .set(admin.auth)
        .send({ permission_codes: ['admin:role.read'] })
        .expect(200);

      const granted = await http()
        .post(`/v1/admin/users/${member.id}/roles`)
        .set(admin.auth)
        .send({ role_id: supportRoleId })
        .expect(201);
      expect(granted.body.permissions).toContain('admin:role.read');
      await http().get('/v1/admin/roles').set(member.auth).expect(200);
      await http()
        .put(`/v1/admin/roles/${supportRoleId}/permissions`)
        .set(member.auth)
        .send({ permission_codes: [] })
        .expect(403);

      await http()
        .delete(`/v1/admin/users/${member.id}/roles/${supportRoleId}`)
        .set(admin.auth)
        .expect(200);
      await http().get('/v1/admin/roles').set(member.auth).expect(403);

      // Retrait logique : la ligne est conservée et datée, avec son auteur
      const row = await prisma.client.userRole.findUniqueOrThrow({
        where: { userId_roleId: { userId: member.id, roleId: supportRoleId } },
      });
      expect(row.revokedAt).not.toBeNull();
      expect(row.revokedById).toBe(admin.id);

      await http()
        .delete(`/v1/admin/users/${member.id}/roles/${supportRoleId}`)
        .set(admin.auth)
        .expect(404)
        .expect((r) => expect(r.body.code).toBe('user_role_not_found'));
    });

    it('retirer une permission d’un rôle la retire à ses membres', async () => {
      await http()
        .put(`/v1/admin/roles/${supportRoleId}/permissions`)
        .set(admin.auth)
        .send({ permission_codes: ['admin:role.read'] })
        .expect(200);
      await http()
        .post(`/v1/admin/users/${member.id}/roles`)
        .set(admin.auth)
        .send({ role_id: supportRoleId })
        .expect(201);
      await http().get('/v1/admin/roles').set(member.auth).expect(200);

      await http()
        .put(`/v1/admin/roles/${supportRoleId}/permissions`)
        .set(admin.auth)
        .send({ permission_codes: [] })
        .expect(200);
      await http().get('/v1/admin/roles').set(member.auth).expect(403);
    });

    it('refuse un rôle inconnu, un utilisateur inconnu et le retrait de ses propres rôles', async () => {
      await http()
        .post(`/v1/admin/users/${member.id}/roles`)
        .set(admin.auth)
        .send({ role_id: randomUUID() })
        .expect(404);
      await http()
        .post(`/v1/admin/users/${randomUUID()}/roles`)
        .set(admin.auth)
        .send({ role_id: supportRoleId })
        .expect(404);
      await http()
        .delete(`/v1/admin/users/${admin.id}/roles/${superAdminRoleId}`)
        .set(admin.auth)
        .expect(409)
        .expect((r) => expect(r.body.code).toBe('cannot_revoke_own_role'));
    });
  },
);
