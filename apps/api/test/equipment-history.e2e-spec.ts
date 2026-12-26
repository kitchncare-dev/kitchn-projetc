import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { verifyEmail } from './verify-email-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; email: string; auth: Auth };
type Entry = {
  id: string;
  source: string;
  kind: string;
  occurred_on: string | null;
  occurred_on_precision: string | null;
  document: { id: string; original_name: string } | null;
  withdrawn_at: string | null;
  withdrawal_reason: string | null;
  allowed_actions: string[];
};
type Page<T> = { items: T[]; total: number };

const PDF = Buffer.from('%PDF-1.7\n% facture de réparation\n');

/** Historique technique des équipements (F09). Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Historique technique (e2e)',
  () => {
    let app: INestApplication<App>;
    let runtime: pg.Client;
    let legalIds: string[];
    let owner: Account;
    let employee: Account;
    let outsider: Account;
    let orgId: string;
    let libraryId: string;
    let equipmentId: string;
    let otherEquipmentId: string;
    let invoiceId: string;
    let otherInvoiceId: string;
    let breakdownId: string;
    let repairId: string;

    const http = () => request(app.getHttpServer());

    async function register(): Promise<Account> {
      const email = `history.${randomUUID()}@example.com`;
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

    async function createEquipment(): Promise<string> {
      const res = await http()
        .post(`/v1/libraries/${libraryId}/equipment`)
        .set(owner.auth)
        .send({ custom_type_name: 'Four', thermal_class: 'HOT' })
        .expect(201);
      return (res.body as { id: string }).id;
    }

    async function uploadInvoice(id: string): Promise<string> {
      const res = await http()
        .post(`/v1/equipment/${id}/documents`)
        .set(owner.auth)
        .field('kind', 'INVOICE')
        .attach('file', PDF, {
          filename: 'facture.pdf',
          contentType: 'application/pdf',
        })
        .expect(201);
      return (res.body as { id: string }).id;
    }

    const declare = (account: Account, body: object, id = equipmentId) =>
      http().post(`/v1/equipment/${id}/history`).set(account.auth).send(body);

    async function history(
      account: Account,
      query: Record<string, string> = {},
    ) {
      const res = await http()
        .get(`/v1/equipment/${equipmentId}/history`)
        .query(query)
        .set(account.auth)
        .expect(200);
      return res.body as Page<Entry>;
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
      const legal = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (legal.body as { id: string }[]).map(
        (document) => document.id,
      );

      owner = await register();
      employee = await register();
      outsider = await register();
      const organization = await http()
        .post('/v1/organizations')
        .set(owner.auth)
        .send({ type: 'CUSTOMER', legal_name: 'Restaurant de l’historique' })
        .expect(201);
      orgId = (organization.body as { id: string }).id;
      const establishment = await http()
        .post(`/v1/organizations/${orgId}/establishments`)
        .set(owner.auth)
        .send({
          name: 'Salle',
          address_line1: '3 rue Haute',
          postal_code: '31000',
          city: 'Toulouse',
        })
        .expect(201);
      const establishmentId = (establishment.body as { id: string }).id;
      const library = await http()
        .post(`/v1/establishments/${establishmentId}/libraries`)
        .set(owner.auth)
        .send({ name: 'Cuisine' })
        .expect(201);
      libraryId = (library.body as { id: string }).id;
      equipmentId = await createEquipment();
      otherEquipmentId = await createEquipment();
      invoiceId = await uploadInvoice(equipmentId);
      otherInvoiceId = await uploadInvoice(otherEquipmentId);

      const invitation = await http()
        .post(`/v1/organizations/${orgId}/invitations`)
        .set(owner.auth)
        .send({ email: employee.email, role: 'CUSTOMER_EMPLOYEE' })
        .expect(201);
      await verifyEmail(app, employee.email);
      await http()
        .post(
          `/v1/invitations/${(invitation.body as { id: string }).id}/accept`,
        )
        .set(employee.auth)
        .expect(200);
      await http()
        .put(`/v1/establishments/${establishmentId}/members`)
        .set(owner.auth)
        .send({ user_ids: [employee.id] })
        .expect(200);
    });

    afterAll(async () => {
      await runtime.end();
      await app.close();
    });

    it('déclare des pannes et réparations passées, avec date approximative ou inconnue et facture jointe', async () => {
      const breakdown = await declare(owner, {
        kind: 'BREAKDOWN',
        occurred_on: '2021-06-15',
        occurred_on_precision: 'YEAR',
        description: 'Ne chauffait plus',
      }).expect(201);
      breakdownId = (breakdown.body as Entry).id;
      expect(breakdown.body).toMatchObject({
        source: 'DECLARED',
        kind: 'BREAKDOWN',
        occurred_on: '2021-01-01',
        occurred_on_precision: 'YEAR',
        document: null,
        allowed_actions: ['withdraw'],
      });

      const repair = await declare(owner, {
        kind: 'REPAIR',
        occurred_on: '2024-03-12',
        description: 'Thermostat remplacé',
        replaced_parts: 'Thermostat',
        document_id: invoiceId,
      }).expect(201);
      repairId = (repair.body as Entry).id;
      expect(repair.body).toMatchObject({
        occurred_on: '2024-03-12',
        occurred_on_precision: 'DAY',
        document: { id: invoiceId, original_name: 'facture.pdf' },
      });

      await declare(owner, {
        kind: 'MAINTENANCE',
        description: 'Entretien annuel, date oubliée',
      }).expect(201);
    });

    it('valide la déclaration', async () => {
      const code = (res: request.Response) =>
        (res.body as { code: string }).code;
      expect(
        code(
          await declare(owner, {
            kind: 'REPAIR',
            description: 'x',
            occurred_on: '2099-01-01',
          }).expect(422),
        ),
      ).toBe('occurred_on_in_future');
      expect(
        code(
          await declare(owner, {
            kind: 'REPAIR',
            description: 'x',
            occurred_on_precision: 'MONTH',
          }).expect(422),
        ),
      ).toBe('occurred_on_precision_without_date');
      expect(
        code(
          await declare(owner, {
            kind: 'REPAIR',
            description: 'x',
            document_id: otherInvoiceId,
          }).expect(422),
        ),
      ).toBe('unknown_document');
      await declare(owner, { kind: 'EXPLOSION', description: 'x' }).expect(422);
      await declare(owner, { kind: 'REPAIR', description: '   ' }).expect(422);
    });

    it('liste du plus récent au plus ancien, dates inconnues à la fin ; filtres', async () => {
      const page = await history(owner);
      expect(page.items.map((entry) => entry.kind)).toEqual([
        'REPAIR',
        'BREAKDOWN',
        'MAINTENANCE',
      ]);
      expect((await history(owner, { kind: 'BREAKDOWN' })).total).toBe(1);
      expect((await history(owner, { source: 'VERIFIED' })).total).toBe(0);
    });

    it('un membre en lecture consulte sans pouvoir déclarer ni retirer', async () => {
      const page = await history(employee);
      expect(page.total).toBe(3);
      expect(
        page.items.every((entry) => entry.allowed_actions.length === 0),
      ).toBe(true);
      await declare(employee, { kind: 'OTHER', description: 'x' }).expect(403);
      await http()
        .post(`/v1/equipment/${equipmentId}/history/${breakdownId}/withdraw`)
        .set(employee.auth)
        .send({ reason: 'x' })
        .expect(403);
    });

    it('retire une déclaration erronée avec un motif, sans l’effacer', async () => {
      const path = `/v1/equipment/${equipmentId}/history/${breakdownId}/withdraw`;
      await http().post(path).set(owner.auth).send({}).expect(422);
      const res = await http()
        .post(path)
        .set(owner.auth)
        .send({ reason: 'Saisie en double' })
        .expect(200);
      expect(res.body).toMatchObject({
        withdrawal_reason: 'Saisie en double',
        allowed_actions: [],
      });
      expect((res.body as Entry).withdrawn_at).not.toBeNull();
      await http()
        .post(path)
        .set(owner.auth)
        .send({ reason: 'Encore' })
        .expect(409);
      await http()
        .post(`/v1/equipment/${otherEquipmentId}/history/${repairId}/withdraw`)
        .set(owner.auth)
        .send({ reason: 'Mauvais équipement' })
        .expect(404);

      expect((await history(owner)).total).toBe(2);
      const all = await history(owner, { include_withdrawn: 'true' });
      expect(all.total).toBe(3);

      const events = await http()
        .get(`/v1/equipment/${equipmentId}/events`)
        .set(owner.auth)
        .expect(200);
      const types = (events.body as Page<{ event_type: string }>).items.map(
        (event) => event.event_type,
      );
      expect(
        types.filter((type) => type === 'HISTORY_ENTRY_ADDED'),
      ).toHaveLength(3);
      expect(types[0]).toBe('HISTORY_ENTRY_WITHDRAWN');
    });

    it('en base : une entrée ne se réécrit pas, et une entrée vérifiée ne se retire pas', async () => {
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          owner.id,
        ]);
        await expect(
          runtime.query(
            "UPDATE app.equipment_history_entries SET description = 'réécrit' WHERE id = $1",
            [repairId],
          ),
        ).rejects.toThrow(/ne se réécrit pas/);
      } finally {
        await runtime.query('ROLLBACK');
      }
      // Entrée vérifiée (créée par une intervention en F16) : simulée en base
      await runtime.query('BEGIN');
      let verifiedId = '';
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          owner.id,
        ]);
        const inserted = await runtime.query<{ id: string }>(
          `INSERT INTO app.equipment_history_entries
           (organization_id, equipment_id, source, kind, description, created_by)
         VALUES ($1, $2, 'VERIFIED', 'REPAIR', 'Intervention vérifiée', $3) RETURNING id`,
          [orgId, equipmentId, owner.id],
        );
        verifiedId = inserted.rows[0].id;
        await runtime.query('COMMIT');
      } catch (error) {
        await runtime.query('ROLLBACK');
        throw error;
      }
      const res = await http()
        .post(`/v1/equipment/${equipmentId}/history/${verifiedId}/withdraw`)
        .set(owner.auth)
        .send({ reason: 'Tentative' })
        .expect(409);
      expect((res.body as { code: string }).code).toBe('verified_entry_locked');
      const verified = (await history(owner, { source: 'VERIFIED' })).items[0];
      expect(verified).toMatchObject({ id: verifiedId, allowed_actions: [] });
    });

    it('isole les organisations', async () => {
      await http()
        .get(`/v1/equipment/${equipmentId}/history`)
        .set(outsider.auth)
        .expect(404);
      await declare(outsider, { kind: 'OTHER', description: 'x' }).expect(404);
      await http()
        .post(`/v1/equipment/${equipmentId}/history/${repairId}/withdraw`)
        .set(outsider.auth)
        .send({ reason: 'x' })
        .expect(404);
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          outsider.id,
        ]);
        const rows = await runtime.query<{ count: string }>(
          'SELECT count(*) FROM app.equipment_history_entries WHERE organization_id = $1',
          [orgId],
        );
        expect(rows.rows[0].count).toBe('0');
      } finally {
        await runtime.query('ROLLBACK');
      }
    });

    it('refuse une déclaration sur un équipement archivé', async () => {
      await http()
        .post(`/v1/equipment/${equipmentId}/archive`)
        .set(owner.auth)
        .expect(200);
      const res = await declare(owner, {
        kind: 'OTHER',
        description: 'x',
      }).expect(409);
      expect((res.body as { code: string }).code).toBe('equipment_archived');
    });
  },
);
