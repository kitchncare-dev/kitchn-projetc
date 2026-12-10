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
type Settings = Record<string, unknown> & { version: number; id: string };

const code = (res: request.Response) => (res.body as { code: string }).code;

/** Frais de déplacement (F13 B) : estimation, frais figés à l'envoi, barème administrable. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Frais de déplacement (e2e)',
  () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;
    let owner: Auth;
    let admin: Auth;
    let orgId: string;
    const sites: Record<string, string> = {};
    const equipment: Record<string, string> = {};

    const http = () => request(app.getHttpServer());

    async function register(withMfa = false) {
      const legal = await http().get('/v1/legal-documents/current').expect(200);
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `fees.${randomUUID()}@example.com`,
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

    async function site(name: string, postalCode: string) {
      const res = await http()
        .post(`/v1/organizations/${orgId}/establishments`)
        .set(owner)
        .send({
          name,
          address_line1: '1 place du Marché',
          postal_code: postalCode,
          city: name,
        })
        .expect(201);
      const id = (res.body as { id: string }).id;
      const library = await http()
        .post(`/v1/establishments/${id}/libraries`)
        .set(owner)
        .send({ name: 'Cuisine' })
        .expect(201);
      const item = await http()
        .post(`/v1/libraries/${(library.body as { id: string }).id}/equipment`)
        .set(owner)
        .send({ custom_type_name: 'Four', thermal_class: 'HOT' })
        .expect(201);
      sites[name] = id;
      equipment[name] = (item.body as { id: string }).id;
    }

    const estimate = async (name: string, urgency: string) =>
      (
        await http()
          .get(`/v1/establishments/${sites[name]}/travel-fee-estimate`)
          .query({ urgency })
          .set(owner)
          .expect(200)
      ).body as {
        travel_fee_cents: number;
        zone: string;
        settings_version: number;
      };

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      prisma = app.get(PrismaService);

      owner = (await register()).auth;
      const adminAccount = await register(true);
      admin = adminAccount.auth;
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: adminAccount.id, roleId: superAdmin.id },
      });

      const organization = await http()
        .post('/v1/organizations')
        .set(owner)
        .send({ type: 'CUSTOMER', legal_name: 'Bistrot des frais' })
        .expect(201);
      orgId = (organization.body as { id: string }).id;
      await site('Paris', '75011');
      await site('Montreuil', '93100');
      await site('Versailles', '78000');
      await site('Lyon', '69001');
    });

    afterAll(async () => {
      await app.close();
    });

    it('estime selon la zone et l’urgence, entre 35 et 70 €', async () => {
      const current = (
        await http().get('/v1/admin/travel-fees').set(admin).expect(200)
      ).body as Settings;
      // Ne vaut que pour le barème de départ (une autre exécution peut l'avoir changé)
      if (current.version !== 1) return;
      expect(await estimate('Paris', 'NORMAL')).toMatchObject({
        zone: 'PARIS',
        travel_fee_cents: 3500,
      });
      expect((await estimate('Montreuil', 'NORMAL')).zone).toBe(
        'INNER_SUBURBS',
      );
      expect((await estimate('Montreuil', 'NORMAL')).travel_fee_cents).toBe(
        4200,
      );
      expect((await estimate('Versailles', 'URGENT')).travel_fee_cents).toBe(
        6900,
      );
      expect((await estimate('Paris', 'SCHEDULED')).travel_fee_cents).toBe(
        3500,
      );
    });

    it('refuse une zone non desservie, dès le brouillon', async () => {
      expect(
        code(
          await http()
            .get(`/v1/establishments/${sites.Lyon}/travel-fee-estimate`)
            .query({ urgency: 'NORMAL' })
            .set(owner)
            .expect(422),
        ),
      ).toBe('zone_not_served');
      expect(
        code(
          await http()
            .post(`/v1/establishments/${sites.Lyon}/service-requests`)
            .set(owner)
            .send({
              equipment_id: equipment.Lyon,
              urgency: 'NORMAL',
              description: 'Panne',
            })
            .expect(422),
        ),
      ).toBe('zone_not_served');
      await http()
        .get(`/v1/establishments/${sites.Paris}/travel-fee-estimate`)
        .query({ urgency: 'TRES_URGENT' })
        .set(owner)
        .expect(422);
    });

    it('fige les frais à l’envoi ; un nouveau barème ne les change pas', async () => {
      const draft = (
        await http()
          .post(`/v1/establishments/${sites.Montreuil}/service-requests`)
          .set(owner)
          .send({
            equipment_id: equipment.Montreuil,
            urgency: 'URGENT',
            description: 'Le four ne s’allume plus',
          })
          .expect(201)
      ).body as { id: string; travel_fee_cents: number | null };
      expect(draft.travel_fee_cents).toBeNull();
      const expected = await estimate('Montreuil', 'URGENT');

      const submitted = (
        await http()
          .post(`/v1/service-requests/${draft.id}/submit`)
          .set(owner)
          .expect(200)
      ).body as {
        travel_fee_cents: number;
        currency: string;
        pricing_snapshot: Record<string, unknown>;
      };
      expect(submitted.travel_fee_cents).toBe(expected.travel_fee_cents);
      expect(submitted.currency).toBe('EUR');
      expect(submitted.pricing_snapshot).toMatchObject({
        zone: 'INNER_SUBURBS',
        urgency: 'URGENT',
        settings_version: expected.settings_version,
      });

      // L'administration change le barème : nouvelle version, auditée
      const before = (
        await http().get('/v1/admin/travel-fees').set(admin).expect(200)
      ).body as Settings;
      const values = {
        base_cents: before.base_cents,
        min_cents: before.min_cents,
        max_cents: before.max_cents,
        paris_coefficient: before.paris_coefficient,
        inner_suburbs_coefficient: before.inner_suburbs_coefficient,
        outer_suburbs_coefficient: before.outer_suburbs_coefficient,
        urgent_coefficient: before.urgent_coefficient,
        normal_coefficient: before.normal_coefficient,
        scheduled_coefficient: before.scheduled_coefficient,
      };
      const updated = (
        await http()
          .put('/v1/admin/travel-fees')
          .set(admin)
          .send({ ...values, inner_suburbs_coefficient: 130 })
          .expect(200)
      ).body as Settings;
      expect(updated.version).toBe(before.version + 1);
      expect(updated.inner_suburbs_coefficient).toBe(130);
      const audit = await http()
        .get('/v1/admin/audit-logs')
        .query({ action: 'travel_fee_settings.updated' })
        .set(admin)
        .expect(200);
      expect(
        (audit.body as { items: { resource_id: string }[] }).items.map(
          (item) => item.resource_id,
        ),
      ).toContain(updated.id);

      const detail = (
        await http()
          .get(`/v1/service-requests/${draft.id}`)
          .set(owner)
          .expect(200)
      ).body as { travel_fee_cents: number };
      expect(detail.travel_fee_cents).toBe(expected.travel_fee_cents);

      // Retour aux valeurs précédentes (nouvelle version)
      await http()
        .put('/v1/admin/travel-fees')
        .set(admin)
        .send(values)
        .expect(200);
    });

    it('réserve le barème à admin:pricing.manage et le valide', async () => {
      await http().get('/v1/admin/travel-fees').set(owner).expect(403);
      await http().put('/v1/admin/travel-fees').set(owner).send({}).expect(403);
      const current = (
        await http().get('/v1/admin/travel-fees').set(admin).expect(200)
      ).body as Settings;
      const values = {
        base_cents: 3500,
        min_cents: 7000,
        max_cents: 3500,
        paris_coefficient: 100,
        inner_suburbs_coefficient: 120,
        outer_suburbs_coefficient: 140,
        urgent_coefficient: 140,
        normal_coefficient: 100,
        scheduled_coefficient: 100,
      };
      expect(
        code(
          await http()
            .put('/v1/admin/travel-fees')
            .set(admin)
            .send(values)
            .expect(422),
        ),
      ).toBe('invalid_fee_bounds');
      const tooHigh = await http()
        .put('/v1/admin/travel-fees')
        .set(admin)
        .send({
          ...values,
          min_cents: 3500,
          max_cents: 7000,
          urgent_coefficient: 1000,
        })
        .expect(422);
      // Message de validation en français, sans le nom technique du champ.
      expect(tooHigh.body.errors).toEqual([
        { field: 'urgent_coefficient', messages: ['300 au plus.'] },
      ]);
      expect(
        (
          (await http().get('/v1/admin/travel-fees').set(admin).expect(200))
            .body as Settings
        ).version,
      ).toBe(current.version);
    });
  },
);
