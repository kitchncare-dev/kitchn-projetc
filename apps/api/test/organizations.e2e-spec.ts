import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { verifyEmail } from './verify-email-helper.js';

type Account = { id: string; email: string; auth: { Authorization: string } };

/** F04 : organisations, membres, invitations, établissements et isolation entre organisations. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Organisations et établissements (e2e)',
  () => {
    let app: INestApplication<App>;
    let legalIds: string[];
    let owner: Account;
    let employee: Account;
    let outsider: Account;
    let orgId: string;
    let establishmentId: string;

    const http = () => request(app.getHttpServer());

    async function register(): Promise<Account> {
      const email = `org.${randomUUID()}@example.com`;
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email,
          password: 'Mot de passe très solide 1!',
          first_name: 'Marie',
          last_name: 'Durand',
          accepted_legal_document_ids: legalIds,
        })
        .expect(201);
      const body = res.body as { access_token: string; user: { id: string } };
      return {
        id: body.user.id,
        email,
        auth: { Authorization: `Bearer ${body.access_token}` },
      };
    }

    async function createOrganization(
      account: Account,
      type = 'CUSTOMER',
      extra: object = {},
    ): Promise<string> {
      const res = await http()
        .post('/v1/organizations')
        .set(account.auth)
        .send({
          type,
          legal_name: `Brasserie ${randomUUID().slice(0, 6)}`,
          ...extra,
        })
        .expect(201);
      return (res.body as { id: string }).id;
    }

    /** Invite l'adresse du compte, qui accepte : il devient membre avec ce rôle. */
    async function addMember(
      organizationId: string,
      account: Account,
      role: string,
    ): Promise<void> {
      const invitation = await http()
        .post(`/v1/organizations/${organizationId}/invitations`)
        .set(owner.auth)
        .send({ email: account.email, role })
        .expect(201);
      await verifyEmail(app, account.email);
      await http()
        .post(
          `/v1/invitations/${(invitation.body as { id: string }).id}/accept`,
        )
        .set(account.auth)
        .expect(200);
    }

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      const res = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (res.body as { id: string }[]).map((document) => document.id);

      owner = await register();
      employee = await register();
      outsider = await register();
      orgId = await createOrganization(owner);
      const est = await http()
        .post(`/v1/organizations/${orgId}/establishments`)
        .set(owner.auth)
        .send({
          name: 'Brasserie du Port',
          address_line1: '1 quai du Port',
          postal_code: '13002',
          city: 'Marseille',
        })
        .expect(201);
      establishmentId = (est.body as { id: string }).id;
    });

    afterAll(async () => {
      await app.close();
    });

    it('le créateur devient propriétaire, avec ses permissions', async () => {
      const res = await http()
        .get('/v1/me/organizations')
        .set(owner.auth)
        .expect(200);
      const mine = (
        res.body.items as { id: string; role: string; permissions: string[] }[]
      ).find((o) => o.id === orgId);
      expect(mine?.role).toBe('CUSTOMER_OWNER');
      expect(mine?.permissions).toEqual(
        expect.arrayContaining([
          'organization.manage_members',
          'establishment.access_all',
        ]),
      );

      const perms = await http()
        .get('/v1/me/permissions')
        .set(owner.auth)
        .expect(200);
      expect(perms.body.organizations).toEqual(
        expect.arrayContaining([
          expect.objectContaining({
            organization_id: orgId,
            roles: ['CUSTOMER_OWNER'],
          }),
        ]),
      );
    });

    it('isole les organisations : un non-membre ne voit ni l’organisation, ni ses membres, ni ses établissements (404)', async () => {
      const notFound = {
        detail: 'Organisation introuvable',
        code: 'organization_not_found',
      };
      await http()
        .get(`/v1/organizations/${orgId}`)
        .set(outsider.auth)
        .expect(404)
        .expect(notFound);
      await http()
        .get(`/v1/organizations/${orgId}/members`)
        .set(outsider.auth)
        .expect(404);
      await http()
        .patch(`/v1/organizations/${orgId}`)
        .set(outsider.auth)
        .send({ legal_name: 'Piratée' })
        .expect(404);
      await http()
        .get(`/v1/organizations/${orgId}/establishments`)
        .set(outsider.auth)
        .expect(404);
      await http()
        .post(`/v1/organizations/${orgId}/invitations`)
        .set(outsider.auth)
        .send({ email: outsider.email, role: 'CUSTOMER_OWNER' })
        .expect(404);
      await http()
        .get(`/v1/establishments/${establishmentId}`)
        .set(outsider.auth)
        .expect(404)
        .expect({
          detail: 'Établissement introuvable',
          code: 'establishment_not_found',
        });
      await http()
        .patch(`/v1/establishments/${establishmentId}`)
        .set(outsider.auth)
        .send({ name: 'X' })
        .expect(404);
      await http()
        .get(`/v1/establishments/${establishmentId}/members`)
        .set(outsider.auth)
        .expect(404);
      // Ses propres listes ne contiennent rien de l'autre organisation
      const mine = await http()
        .get('/v1/me/organizations')
        .set(outsider.auth)
        .expect(200);
      expect(
        (mine.body.items as { id: string }[]).map((o) => o.id),
      ).not.toContain(orgId);
    });

    it('répond 404 à un identifiant mal formé ou inconnu', async () => {
      await http()
        .get('/v1/organizations/pas-un-uuid')
        .set(owner.auth)
        .expect(404);
      await http()
        .get(`/v1/organizations/${randomUUID()}`)
        .set(owner.auth)
        .expect(404);
      await http()
        .get(`/v1/establishments/${randomUUID()}`)
        .set(owner.auth)
        .expect(404);
    });

    it('modifie l’organisation et refuse un SIRET déjà utilisé', async () => {
      const siret = String(Date.now()).padStart(14, '0').slice(-14);
      await http()
        .patch(`/v1/organizations/${orgId}`)
        .set(owner.auth)
        .send({ siret, city: 'Marseille' })
        .expect(200);
      const other = await createOrganization(outsider);
      await http()
        .patch(`/v1/organizations/${other}`)
        .set(outsider.auth)
        .send({ siret })
        .expect(409)
        .expect((res) => expect(res.body.code).toBe('siret_taken'));
      await http()
        .patch(`/v1/organizations/${orgId}`)
        .set(owner.auth)
        .send({ siret: '123' })
        .expect(422);
    });

    it('invitation : seul le compte invité la voit et peut y répondre', async () => {
      const invitation = await http()
        .post(`/v1/organizations/${orgId}/invitations`)
        .set(owner.auth)
        .send({ email: employee.email, role: 'CUSTOMER_EMPLOYEE' })
        .expect(201);
      const id = (invitation.body as { id: string }).id;

      const pending = await http()
        .get('/v1/me/invitations')
        .set(employee.auth)
        .expect(200);
      expect((pending.body as { id: string }[]).map((i) => i.id)).toContain(id);
      const others = await http()
        .get('/v1/me/invitations')
        .set(outsider.auth)
        .expect(200);
      expect((others.body as { id: string }[]).map((i) => i.id)).not.toContain(
        id,
      );

      await http()
        .post(`/v1/invitations/${id}/accept`)
        .set(outsider.auth)
        .expect(404);
      // Adresse pas encore vérifiée : rien ne prouve que ce compte appartient à la personne invitée
      for (const answer of ['accept', 'decline'])
        await http()
          .post(`/v1/invitations/${id}/${answer}`)
          .set(employee.auth)
          .expect(403)
          .expect((res) => expect(res.body.code).toBe('email_not_verified'));
      await http()
        .get(`/v1/organizations/${orgId}`)
        .set(employee.auth)
        .expect(404);
      await verifyEmail(app, employee.email);
      await http()
        .post(`/v1/invitations/${id}/accept`)
        .set(employee.auth)
        .expect(200);
      await http()
        .post(`/v1/invitations/${id}/accept`)
        .set(employee.auth)
        .expect(409)
        .expect((res) => expect(res.body.code).toBe('invitation_not_pending'));
      await http()
        .post(`/v1/organizations/${orgId}/invitations`)
        .set(owner.auth)
        .send({ email: employee.email, role: 'CUSTOMER_EMPLOYEE' })
        .expect(409)
        .expect((res) => expect(res.body.code).toBe('already_member'));
    });

    it('refuse un rôle d’une autre portée', async () => {
      await http()
        .post(`/v1/organizations/${orgId}/invitations`)
        .set(owner.auth)
        .send({
          email: `x.${randomUUID()}@example.com`,
          role: 'TECHNICIAN_MEMBER',
        })
        .expect(422)
        .expect((res) => expect(res.body.code).toBe('role_not_allowed'));
      await http()
        .post(`/v1/organizations/${orgId}/invitations`)
        .set(owner.auth)
        .send({ email: `x.${randomUUID()}@example.com`, role: 'SUPER_ADMIN' })
        .expect(422);
    });

    it('un employé ne voit que les établissements attribués, et ne peut pas modifier l’organisation', async () => {
      await http()
        .get(`/v1/organizations/${orgId}`)
        .set(employee.auth)
        .expect(200);
      await http()
        .patch(`/v1/organizations/${orgId}`)
        .set(employee.auth)
        .send({ city: 'Lyon' })
        .expect(403);
      await http()
        .get(`/v1/organizations/${orgId}/invitations`)
        .set(employee.auth)
        .expect(403);

      const before = await http()
        .get(`/v1/organizations/${orgId}/establishments`)
        .set(employee.auth)
        .expect(200);
      expect(before.body.total).toBe(0);
      await http()
        .get(`/v1/establishments/${establishmentId}`)
        .set(employee.auth)
        .expect(404);

      const none = await http()
        .get(`/v1/establishments/${establishmentId}/members`)
        .set(owner.auth)
        .expect(200);
      expect(none.body).toEqual({
        establishment_id: establishmentId,
        user_ids: [],
      });
      await http()
        .put(`/v1/establishments/${establishmentId}/members`)
        .set(owner.auth)
        .send({ user_ids: [employee.id] })
        .expect(200);
      const granted = await http()
        .get(`/v1/establishments/${establishmentId}/members`)
        .set(owner.auth)
        .expect(200);
      expect(granted.body.user_ids).toEqual([employee.id]);
      // Lire les accès demande organization.manage_members
      await http()
        .get(`/v1/establishments/${establishmentId}/members`)
        .set(employee.auth)
        .expect(403);
      const after = await http()
        .get(`/v1/organizations/${orgId}/establishments`)
        .set(employee.auth)
        .expect(200);
      expect(after.body.total).toBe(1);
      await http()
        .get(`/v1/establishments/${establishmentId}`)
        .set(employee.auth)
        .expect(200);
      await http()
        .patch(`/v1/establishments/${establishmentId}`)
        .set(employee.auth)
        .send({ name: 'Nouveau nom' })
        .expect(403);
    });

    it('change le rôle d’un membre : les droits suivent', async () => {
      const res = await http()
        .patch(`/v1/organizations/${orgId}/members/${employee.id}`)
        .set(owner.auth)
        .send({ role: 'CUSTOMER_MANAGER' })
        .expect(200);
      expect(res.body.role).toBe('CUSTOMER_MANAGER');
      await http()
        .patch(`/v1/establishments/${establishmentId}`)
        .set(employee.auth)
        .send({ contact_phone: '+33 4 91 00 00 00' })
        .expect(200);
    });

    it('protège le dernier propriétaire', async () => {
      await http()
        .post(`/v1/organizations/${orgId}/members/${owner.id}/revoke`)
        .set(owner.auth)
        .expect(409)
        .expect((res) => expect(res.body.code).toBe('last_owner'));
      await http()
        .patch(`/v1/organizations/${orgId}/members/${owner.id}`)
        .set(owner.auth)
        .send({ role: 'CUSTOMER_EMPLOYEE' })
        .expect(409);
    });

    it('refuse d’attribuer un établissement à un non-membre', async () => {
      await http()
        .put(`/v1/establishments/${establishmentId}/members`)
        .set(owner.auth)
        .send({ user_ids: [outsider.id] })
        .expect(422)
        .expect((res) => expect(res.body.code).toBe('not_a_member'));
    });

    it('archive un établissement : masqué par défaut, plus modifiable', async () => {
      const est = await http()
        .post(`/v1/organizations/${orgId}/establishments`)
        .set(owner.auth)
        .send({
          name: 'Annexe',
          address_line1: '2 rue Haute',
          postal_code: '13001',
          city: 'Marseille',
        })
        .expect(201);
      const id = (est.body as { id: string }).id;
      await http()
        .post(`/v1/establishments/${id}/archive`)
        .set(owner.auth)
        .expect(200);
      await http()
        .post(`/v1/establishments/${id}/archive`)
        .set(owner.auth)
        .expect(409);
      await http()
        .patch(`/v1/establishments/${id}`)
        .set(owner.auth)
        .send({ name: 'Y' })
        .expect(409);

      const active = await http()
        .get(`/v1/organizations/${orgId}/establishments`)
        .set(owner.auth)
        .expect(200);
      expect(
        (active.body.items as { id: string }[]).map((e) => e.id),
      ).not.toContain(id);
      const all = await http()
        .get(`/v1/organizations/${orgId}/establishments?include_archived=true`)
        .set(owner.auth)
        .expect(200);
      expect((all.body.items as { id: string }[]).map((e) => e.id)).toContain(
        id,
      );
    });

    it('pagine les listes', async () => {
      const res = await http()
        .get(`/v1/organizations/${orgId}/members?limit=1&offset=0`)
        .set(owner.auth)
        .expect(200);
      expect(res.body.items).toHaveLength(1);
      expect(res.body.total).toBeGreaterThanOrEqual(2);
      await http()
        .get(`/v1/organizations/${orgId}/members?limit=500`)
        .set(owner.auth)
        .expect(422);
    });

    it('une organisation technicienne n’a pas d’établissement', async () => {
      const tech = await createOrganization(owner, 'TECHNICIAN');
      await http()
        .post(`/v1/organizations/${tech}/establishments`)
        .set(owner.auth)
        .send({ name: 'X', address_line1: 'X', postal_code: '1', city: 'X' })
        .expect(403);
      const res = await http()
        .get('/v1/me/organizations')
        .set(owner.auth)
        .expect(200);
      const techOrg = (res.body.items as { id: string; role: string }[]).find(
        (o) => o.id === tech,
      );
      expect(techOrg?.role).toBe('TECHNICIAN_OWNER');
    });

    it('retirer un membre lui retire l’accès à l’organisation et aux établissements ; il peut être réinvité', async () => {
      await http()
        .post(`/v1/organizations/${orgId}/members/${employee.id}/revoke`)
        .set(owner.auth)
        .expect(204);
      await http()
        .get(`/v1/organizations/${orgId}`)
        .set(employee.auth)
        .expect(404);
      await http()
        .get(`/v1/establishments/${establishmentId}`)
        .set(employee.auth)
        .expect(404);
      const access = await http()
        .get(`/v1/establishments/${establishmentId}/members`)
        .set(owner.auth)
        .expect(200);
      expect(access.body.user_ids).not.toContain(employee.id);

      await addMember(orgId, employee, 'CUSTOMER_EMPLOYEE');
      await http()
        .get(`/v1/organizations/${orgId}`)
        .set(employee.auth)
        .expect(200);
      // L'accès à l'établissement n'est pas rendu automatiquement
      await http()
        .get(`/v1/establishments/${establishmentId}`)
        .set(employee.auth)
        .expect(404);
    });
  },
);
