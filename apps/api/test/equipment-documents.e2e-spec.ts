import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PNG } from './photo-helper.js';
import { verifyEmail } from './verify-email-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; email: string; auth: Auth };
type Document = {
  id: string;
  kind: string;
  original_name: string;
  mime_type: string;
  size_bytes: number;
  archived_at: string | null;
};

const PDF = Buffer.from('%PDF-1.7\n% garantie de test\n');

/** Photos et documents des équipements (F08, ADR 0008), stockage en mémoire en test. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Photos et documents des équipements (e2e)',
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
    let photoId: string;
    let warrantyId: string;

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

    const upload = (
      account: Account,
      buffer: Buffer,
      filename: string,
      kind: string,
      id = equipmentId,
    ) =>
      http()
        .post(`/v1/equipment/${id}/documents`)
        .set(account.auth)
        .field('kind', kind)
        .attach('file', buffer, {
          filename,
          contentType: 'application/octet-stream',
        });

    async function equipment() {
      const res = await http()
        .get(`/v1/equipment/${equipmentId}`)
        .set(owner.auth)
        .expect(200);
      return res.body as {
        version: number;
        warranty_document_missing: boolean;
      };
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
      const library = await http()
        .post(`/v1/establishments/${establishmentId}/libraries`)
        .set(owner.auth)
        .send({ name: 'Cuisine' })
        .expect(201);
      libraryId = (library.body as { id: string }).id;
      const created = await http()
        .post(`/v1/libraries/${libraryId}/equipment`)
        .set(owner.auth)
        .send({
          custom_type_name: 'Four',
          thermal_class: 'HOT',
          warranty_status: 'YES',
        })
        .expect(201);
      equipmentId = (created.body as { id: string }).id;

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

    it('ajoute une photo : type réel détecté, nom nettoyé, taille', async () => {
      const res = await upload(
        owner,
        PNG,
        '../photo "plaque".png',
        'PHOTO',
      ).expect(201);
      const document = res.body as Document;
      photoId = document.id;
      expect(document).toMatchObject({
        kind: 'PHOTO',
        mime_type: 'image/png',
        original_name: 'photo plaque.png',
        size_bytes: PNG.length,
        archived_at: null,
      });
    });

    it('refuse un fichier absent, d’un type non accepté, trop gros, ou un type de document inconnu', async () => {
      const code = (res: request.Response) =>
        (res.body as { code: string }).code;
      expect(
        code(
          await http()
            .post(`/v1/equipment/${equipmentId}/documents`)
            .set(owner.auth)
            .field('kind', 'PHOTO')
            .expect(422),
        ),
      ).toBe('file_required');
      expect(
        code(
          await upload(
            owner,
            Buffer.from('<script>alert(1)</script>'),
            'photo.jpg',
            'PHOTO',
          ).expect(422),
        ),
      ).toBe('unsupported_file_type');
      const tooBig = Buffer.alloc(10 * 1024 * 1024 + 1, 0);
      tooBig.set([0xff, 0xd8, 0xff], 0);
      expect(
        code(await upload(owner, tooBig, 'enorme.jpg', 'PHOTO').expect(413)),
      ).toBe('payload_too_large');
      await upload(owner, PNG, 'photo.png', 'SELFIE').expect(422);
    });

    it('signale une garantie sans document, puis plus après l’ajout du document de garantie', async () => {
      expect((await equipment()).warranty_document_missing).toBe(true);
      const res = await upload(owner, PDF, 'garantie.pdf', 'WARRANTY').expect(
        201,
      );
      warrantyId = (res.body as Document).id;
      expect((res.body as Document).mime_type).toBe('application/pdf');
      expect((await equipment()).warranty_document_missing).toBe(false);
    });

    it('un membre en lecture liste et ouvre les documents (lien temporaire), sans pouvoir en ajouter', async () => {
      const list = await http()
        .get(`/v1/equipment/${equipmentId}/documents`)
        .set(employee.auth)
        .expect(200);
      expect(
        (list.body as Document[]).map((document) => document.id).sort(),
      ).toEqual([photoId, warrantyId].sort());
      const link = await http()
        .get(`/v1/equipment-documents/${photoId}/download`)
        .set(employee.auth)
        .expect(200);
      const body = link.body as { url: string; expires_at: string };
      expect(body.url.startsWith(`memory://files/org/${orgId}/`)).toBe(true);
      const ttl = new Date(body.expires_at).getTime() - Date.now();
      expect(ttl).toBeGreaterThan(4 * 60 * 1000);
      expect(ttl).toBeLessThanOrEqual(5 * 60 * 1000);
      await upload(employee, PNG, 'photo.png', 'PHOTO').expect(403);
      await http()
        .post(`/v1/equipment-documents/${photoId}/archive`)
        .set(employee.auth)
        .expect(403);
    });

    it('archive un document (fichier conservé), noté dans l’historique', async () => {
      await http()
        .post(`/v1/equipment-documents/${warrantyId}/archive`)
        .set(owner.auth)
        .expect(200);
      await http()
        .post(`/v1/equipment-documents/${warrantyId}/archive`)
        .set(owner.auth)
        .expect(409);
      const active = await http()
        .get(`/v1/equipment/${equipmentId}/documents`)
        .set(owner.auth)
        .expect(200);
      expect(
        (active.body as Document[]).map((document) => document.id),
      ).toEqual([photoId]);
      const all = await http()
        .get(`/v1/equipment/${equipmentId}/documents`)
        .query({ include_archived: 'true' })
        .set(owner.auth)
        .expect(200);
      expect((all.body as Document[]).length).toBe(2);
      expect((await equipment()).warranty_document_missing).toBe(true);

      const events = await http()
        .get(`/v1/equipment/${equipmentId}/events`)
        .set(owner.auth)
        .expect(200);
      expect(
        (events.body as { items: { event_type: string }[] }).items.map(
          (event) => event.event_type,
        ),
      ).toEqual([
        'DOCUMENT_ARCHIVED',
        'DOCUMENT_ADDED',
        'DOCUMENT_ADDED',
        'CREATED',
      ]);
    });

    it('isole les organisations : documents et fichiers invisibles depuis une autre organisation', async () => {
      await http()
        .get(`/v1/equipment/${equipmentId}/documents`)
        .set(outsider.auth)
        .expect(404);
      await http()
        .get(`/v1/equipment-documents/${photoId}/download`)
        .set(outsider.auth)
        .expect(404);
      await http()
        .post(`/v1/equipment-documents/${photoId}/archive`)
        .set(outsider.auth)
        .expect(404);
      await upload(outsider, PNG, 'photo.png', 'PHOTO').expect(404);
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          outsider.id,
        ]);
        const files = await runtime.query<{ count: string }>(
          'SELECT count(*) FROM app.files WHERE organization_id = $1',
          [orgId],
        );
        expect(files.rows[0].count).toBe('0');
        const documents = await runtime.query<{ count: string }>(
          'SELECT count(*) FROM app.equipment_documents WHERE organization_id = $1',
          [orgId],
        );
        expect(documents.rows[0].count).toBe('0');
      } finally {
        await runtime.query('ROLLBACK');
      }
    });

    it('refuse un ajout sur un équipement archivé', async () => {
      await http()
        .post(`/v1/equipment/${equipmentId}/archive`)
        .set(owner.auth)
        .expect(200);
      const res = await upload(owner, PNG, 'photo.png', 'PHOTO').expect(409);
      expect((res.body as { code: string }).code).toBe('equipment_archived');
    });
  },
);
