import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import type { PlatformKpisDto } from '../src/modules/analytics/dto/platform-kpis.dto.js';
import { enrollMfa } from './mfa-helper.js';

type Account = { id: string; auth: { Authorization: string } };

const PASSWORD = 'Mot de passe très solide 1!';
/** Mois du passé, réservé à ce test : aucune autre donnée n'y tombe. */
const MONTH = '2001-03';

/**
 * Indicateurs de la plateforme (F29) : agrégats réservés à admin:analytics.read, calculés sur toutes les
 * organisations. Les données du test sont datées de mars 2001 (et février pour le mois précédent). Ignoré sans base.
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Indicateurs de la plateforme (e2e)',
  () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;
    let owner: pg.Client;
    let legalIds: string[];
    let admin: Account;
    let customer: Account;

    const http = () => request(app.getHttpServer());

    async function register(mfa: boolean): Promise<Account> {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `kpi.${randomUUID()}@example.com`,
          password: PASSWORD,
          first_name: 'Léa',
          last_name: 'Bernard',
          accepted_legal_document_ids: legalIds,
        })
        .expect(201);
      const body = res.body as { access_token: string; user: { id: string } };
      const auth = { Authorization: `Bearer ${body.access_token}` };
      if (mfa) await enrollMfa(http, auth);
      return { id: body.user.id, auth };
    }

    /** Brouillon créé par l'API, puis daté et passé au statut voulu par le propriétaire de la base. */
    async function seedRequest(
      establishmentId: string,
      libraryId: string,
      urgency: 'URGENT' | 'NORMAL',
    ): Promise<string> {
      const equipment = await http()
        .post(`/v1/libraries/${libraryId}/equipment`)
        .set(customer.auth)
        .send({
          custom_type_name: 'Four',
          thermal_class: 'HOT',
          model: 'XR-200',
        })
        .expect(201);
      const equipmentId = (equipment.body as { id: string }).id;
      const res = await http()
        .post(`/v1/establishments/${establishmentId}/service-requests`)
        .set(customer.auth)
        .send({
          equipment_id: equipmentId,
          urgency,
          description: 'Le four ne chauffe plus.',
        });
      if (res.status !== 201) throw new Error(JSON.stringify(res.body));
      return (res.body as { id: string }).id;
    }

    async function setRequest(
      id: string,
      status: string,
      submittedAt: string | null,
      extra = '',
    ) {
      await owner.query(
        `UPDATE app.service_requests
           SET status = $2::app.service_request_status,
               submitted_at = $3::timestamptz,
               created_at = coalesce($3::timestamptz, '2001-03-02T10:00:00Z'),
               equipment_snapshot = CASE WHEN $3::timestamptz IS NULL THEN NULL ELSE '{}'::jsonb END,
               establishment_snapshot = CASE WHEN $3::timestamptz IS NULL THEN NULL ELSE '{}'::jsonb END
               ${extra}
         WHERE id = $1`,
        [id, status, submittedAt],
      );
    }

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      prisma = app.get(PrismaService);

      // Propriétaire de la base (hors RLS) : seul à pouvoir dater les données du test
      const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      owner = new pg.Client({ connectionString: url.toString() });
      await owner.connect();

      const res = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (res.body as { id: string }[]).map((document) => document.id);
      admin = await register(true);
      customer = await register(false);
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdmin.id },
      });

      // Restaurateur : organisation, établissement, équipement
      const org = await http()
        .post('/v1/organizations')
        .set(customer.auth)
        .send({
          type: 'CUSTOMER',
          legal_name: `Bistrot ${randomUUID().slice(0, 6)}`,
        })
        .expect(201);
      const orgId = (org.body as { id: string }).id;
      const site = await http()
        .post(`/v1/organizations/${orgId}/establishments`)
        .set(customer.auth)
        .send({
          name: 'Site de Paris',
          address_line1: '3 rue des Halles',
          postal_code: '75001',
          city: 'Paris',
        })
        .expect(201);
      const siteId = (site.body as { id: string }).id;
      const library = await http()
        .post(`/v1/establishments/${siteId}/libraries`)
        .set(customer.auth)
        .send({ name: 'Cuisine' })
        .expect(201);
      const libraryId = (library.body as { id: string }).id;

      // Mars 2001 : en recherche (urgente), clôturée, annulée ; exclues : supprimée et brouillon
      const searching = await seedRequest(siteId, libraryId, 'URGENT');
      await setRequest(searching, 'SUBMITTED', '2001-03-05T09:00:00Z');
      const completed = await seedRequest(siteId, libraryId, 'NORMAL');
      await setRequest(completed, 'COMPLETED', '2001-03-06T09:00:00Z');
      const cancelled = await seedRequest(siteId, libraryId, 'NORMAL');
      await setRequest(
        cancelled,
        'CANCELLED',
        '2001-03-07T09:00:00Z',
        `, cancelled_at = '2001-03-07T10:00:00Z'`,
      );
      const deleted = await seedRequest(siteId, libraryId, 'NORMAL');
      await setRequest(
        deleted,
        'CANCELLED',
        '2001-03-08T09:00:00Z',
        `, cancelled_at = '2001-03-08T10:00:00Z', deleted_at = '2001-03-09T10:00:00Z', deleted_by = created_by`,
      );
      const draft = await seedRequest(siteId, libraryId, 'NORMAL');
      await setRequest(draft, 'DRAFT', null);
      // Février 2001 (mois précédent) : recherche terminée sans technicien
      const previous = await seedRequest(siteId, libraryId, 'NORMAL');
      await setRequest(previous, 'NO_TECHNICIAN', '2001-02-20T09:00:00Z');
      // Organisation cliente créée en mars 2001
      await owner.query(
        `UPDATE app.organizations SET created_at = '2001-03-10T10:00:00Z' WHERE id = $1`,
        [orgId],
      );
    });

    afterAll(async () => {
      await owner.end();
      await app.close();
    });

    it('réserve les indicateurs à admin:analytics.read', async () => {
      await http().get('/v1/admin/kpis').expect(401);
      await http().get('/v1/admin/kpis').set(customer.auth).expect(403);
      // Sans la permission, la fonction SQL refuse aussi un appel direct
      await expect(
        prisma.client
          .$queryRaw`SELECT * FROM app.platform_kpis(now(), now(), now())`,
      ).rejects.toThrow();
    });

    it('refuse un mois mal formé', async () => {
      await http()
        .get('/v1/admin/kpis')
        .query({ month: '2001-13' })
        .set(admin.auth)
        .expect(422);
    });

    it('compte les demandes du mois, sans brouillon ni demande supprimée, et le mois précédent', async () => {
      const body = (
        await http()
          .get('/v1/admin/kpis')
          .query({ month: MONTH })
          .set(admin.auth)
          .expect(200)
      ).body as PlatformKpisDto;
      expect(body.month).toBe(MONTH);
      expect(body.previous_month).toBe('2001-02');
      expect(body.current.requests).toEqual({
        submitted: 3,
        urgent: 1,
        searching: 1,
        assigned: 0,
        completed: 1,
        cancelled: 1,
        no_technician: 0,
      });
      expect(body.previous.requests).toMatchObject({
        submitted: 1,
        no_technician: 1,
      });
      expect(body.current.quality).toMatchObject({
        customer_signups: 1,
        quote_acceptance_rate: null,
        reviews_count: 0,
        punctuality_average: null,
      });
      expect(body.current.delays).toEqual({
        acceptance_minutes: null,
        arrival_minutes: null,
        closure_minutes: null,
      });
      expect(body.current.amounts).toMatchObject({
        total_cents: 0,
        average_repair_cents: null,
      });
      // État actuel : au moins la demande encore en recherche
      expect(body.now.requests_searching).toBeGreaterThanOrEqual(1);
    });

    it('prend le mois en cours par défaut', async () => {
      const body = (
        await http().get('/v1/admin/kpis').set(admin.auth).expect(200)
      ).body as PlatformKpisDto;
      expect(body.month).toMatch(/^\d{4}-\d{2}$/);
      expect(body.month).not.toBe(MONTH);
    });
  },
);
