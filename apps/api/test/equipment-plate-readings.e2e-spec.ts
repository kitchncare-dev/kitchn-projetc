import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import {
  PlateReader,
  type PlateReading,
} from '../src/modules/equipment/plate/plate-reader.js';
import { PNG } from './photo-helper.js';
import { vi } from 'vitest';
import { verifyEmail } from './verify-email-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; email: string; auth: Auth };
const PDF = Buffer.from('%PDF-1.7\n');

/** Lecture des plaques signalétiques (F32, ADR 0030), service de lecture remplacé. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Lecture des plaques signalétiques (e2e)',
  () => {
    let app: INestApplication<App>;
    let legalIds: string[];
    let owner: Account;
    let employee: Account;
    let outsider: Account;
    let orgId: string;

    const http = () => request(app.getHttpServer());

    async function register(): Promise<Account> {
      const email = `documents.${randomUUID()}@example.com`;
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

    const reader = { read: vi.fn<PlateReader['read']>() };
    const reading = (fields: Partial<PlateReading> = {}): PlateReading => ({
      lines: [],
      model: null,
      serialNumber: null,
      powerKw: null,
      details: [],
      ...fields,
    });
    const scan = (account: Account, file = PNG) =>
      http()
        .post(`/v1/organizations/${orgId}/equipment-plate-readings`)
        .set(account.auth)
        .attach('file', file, { filename: 'plaque.png' });
    const code = (res: request.Response) => (res.body as { code: string }).code;

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      })
        .overrideProvider(PlateReader)
        .useValue(reader)
        .compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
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
        .send({ type: 'CUSTOMER', legal_name: 'Restaurant des documents' })
        .expect(201);
      orgId = (organization.body as { id: string }).id;
      const establishment = await http()
        .post(`/v1/organizations/${orgId}/establishments`)
        .set(owner.auth)
        .send({
          name: 'Salle',
          address_line1: '2 rue Neuve',
          postal_code: '75001',
          city: 'Paris',
        })
        .expect(201);
      const establishmentId = (establishment.body as { id: string }).id;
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

    beforeEach(() => {
      reader.read.mockReset();
    });

    afterAll(async () => {
      await app.close();
    });

    it('propose les champs lus, avec la marque et le type du catalogue', async () => {
      const types = await http()
        .get('/v1/catalog/equipment-types')
        .set(owner.auth)
        .expect(200);
      const type = (types.body as { items: { id: string; name: string }[] })
        .items[0];
      reader.read.mockResolvedValue(
        reading({
          lines: [`${type?.name.toUpperCase()} 400V`],
          model: 'IM-45',
          serialNumber: 'F02317K',
          powerKw: 1.2,
          details: [{ label: 'Tension', value: '400 V' }],
        }),
      );
      const res = await scan(owner).expect(200);
      expect(res.body).toEqual({
        brand_id: null,
        brand_name: null,
        equipment_type_id: type?.id,
        equipment_type_name: type?.name,
        model: 'IM-45',
        serial_number: 'F02317K',
        power_kw: 1.2,
        plate_details: [{ label: 'Tension', value: '400 V' }],
      });
      expect(reader.read.mock.calls[0]?.[0].equals(PNG)).toBe(true);
    });

    it('répond des champs vides pour une plaque illisible', async () => {
      reader.read.mockResolvedValue(reading());
      const res = await scan(owner).expect(200);
      const { plate_details, ...fields } = res.body as Record<string, unknown>;
      expect(plate_details).toEqual([]);
      expect(Object.values(fields).every((v) => v === null)).toBe(true);
    });

    it('répond 503 si le service de lecture est absent ou en panne', async () => {
      reader.read.mockRejectedValue(new Error('arrêté'));
      expect(code(await scan(owner).expect(503))).toBe(
        'plate_reader_unavailable',
      );
    });

    it('refuse un PDF, un fichier inconnu ou absent, sans appeler le service', async () => {
      expect(code(await scan(owner, PDF).expect(422))).toBe(
        'unsupported_file_type',
      );
      await scan(owner, Buffer.from('texte')).expect(422);
      const missing = await http()
        .post(`/v1/organizations/${orgId}/equipment-plate-readings`)
        .set(owner.auth)
        .expect(422);
      expect(code(missing)).toBe('file_required');
      expect(reader.read).not.toHaveBeenCalled();
    });

    it('est fermée aux autres organisations, aux salariés sans droit et sans session', async () => {
      await scan(outsider).expect(404);
      await scan(employee).expect(403);
      await http()
        .post(`/v1/organizations/${orgId}/equipment-plate-readings`)
        .expect(401);
      expect(reader.read).not.toHaveBeenCalled();
    });

    it('limite les lectures à 20 par heure et par personne', async () => {
      reader.read.mockResolvedValue(reading());
      let status = 200;
      let count = 0;
      while (status !== 429 && count < 25) {
        status = (await scan(owner)).status;
        count++;
      }
      expect(status).toBe(429);
    });
  },
);
