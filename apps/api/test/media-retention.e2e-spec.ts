import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { FileStorage } from '../src/modules/files/file-storage.js';
import { MediaRetentionService } from '../src/modules/files/media-retention.service.js';
import { MemoryFileStorage } from '../src/modules/files/memory-file-storage.js';

type Auth = { Authorization: string };
type Account = { id: string; auth: Auth };
type Attachment = { id: string; expired: boolean };

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('photo de la panne'),
]);
const code = (res: request.Response) => (res.body as { code: string }).code;

/**
 * Rétention des médias d'intervention (ADR 0025) : effacés 7 jours après la clôture ou l'annulation de la demande,
 * jamais avant, jamais une demande ouverte ; fiche gardée, téléchargement en 410. Ignoré sans base.
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Rétention des médias (e2e)',
  () => {
    let app: INestApplication<App>;
    let owner: pg.Client;
    let legalIds: string[];
    let account: Account;
    let libraryId: string;
    let establishmentId: string;
    let retention: MediaRetentionService;
    let storage: MemoryFileStorage;

    const http = () => request(app.getHttpServer());

    async function register(): Promise<Account> {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `retention.${randomUUID()}@example.com`,
          password: 'Mot de passe très solide 1!',
          first_name: 'Camille',
          last_name: 'Martin',
          accepted_legal_document_ids: legalIds,
        })
        .expect(201);
      const body = res.body as { access_token: string; user: { id: string } };
      return {
        id: body.user.id,
        auth: { Authorization: `Bearer ${body.access_token}` },
      };
    }

    /** Brouillon avec une photo jointe ; annulé si demandé. */
    async function requestWithPhoto(cancel: boolean) {
      // Une demande ouverte au plus par équipement : un équipement par scénario
      const equipment = await http()
        .post(`/v1/libraries/${libraryId}/equipment`)
        .set(account.auth)
        .send({ custom_type_name: 'Four mixte', thermal_class: 'HOT' })
        .expect(201);
      const equipmentId = (equipment.body as { id: string }).id;
      const created = await http()
        .post(`/v1/establishments/${establishmentId}/service-requests`)
        .set(account.auth)
        .send({
          equipment_id: equipmentId,
          urgency: 'URGENT',
          description: 'Le compresseur ne démarre plus',
        })
        .expect(201);
      const id = (created.body as { id: string }).id;
      const added = await http()
        .post(`/v1/service-requests/${id}/attachments`)
        .set(account.auth)
        .attach('file', PNG, {
          filename: 'panne.png',
          contentType: 'image/png',
        })
        .expect(201);
      const attachmentId = (added.body as { id: string }).id;
      if (cancel)
        await http()
          .post(`/v1/service-requests/${id}/cancel`)
          .set(account.auth)
          .send({})
          .expect(200);
      const { rows } = await owner.query<{ id: string; storage_key: string }>(
        `SELECT f.id, f.storage_key FROM app.files f
           JOIN app.service_request_attachments a ON a.file_id = f.id
          WHERE a.id = $1`,
        [attachmentId],
      );
      const file = rows[0];
      if (!file) throw new Error('fichier introuvable');
      return { id, attachmentId, fileId: file.id, storageKey: file.storage_key };
    }

    /** Recule la clôture et l'envoi du média de `days` jours. */
    async function age(requestId: string, fileId: string, days: number) {
      await owner.query(
        `UPDATE app.service_request_status_history
            SET occurred_at = occurred_at - make_interval(days => $2)
          WHERE service_request_id = $1`,
        [requestId, days],
      );
      await owner.query(
        `UPDATE app.service_requests
            SET cancelled_at = cancelled_at - make_interval(days => $2)
          WHERE id = $1`,
        [requestId, days],
      );
      await owner.query(
        `UPDATE app.files SET created_at = created_at - make_interval(days => $2) WHERE id = $1`,
        [fileId, days],
      );
    }

    const purgedAt = async (fileId: string) =>
      (
        await owner.query<{ purged_at: Date | null }>(
          'SELECT purged_at FROM app.files WHERE id = $1',
          [fileId],
        )
      ).rows[0]?.purged_at ?? null;

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      retention = app.get(MediaRetentionService);
      storage = app.get(FileStorage) as MemoryFileStorage;
      const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      owner = new pg.Client({ connectionString: url.toString() });
      await owner.connect();
      const legal = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (legal.body as { id: string }[]).map(
        (document) => document.id,
      );
      account = await register();
      const org = await http()
        .post('/v1/organizations')
        .set(account.auth)
        .send({ type: 'CUSTOMER', legal_name: 'Brasserie de la rétention' })
        .expect(201);
      const site = await http()
        .post(
          `/v1/organizations/${(org.body as { id: string }).id}/establishments`,
        )
        .set(account.auth)
        .send({
          name: 'Site de Paris',
          address_line1: '3 rue des Halles',
          postal_code: '75001',
          city: 'Paris',
        })
        .expect(201);
      establishmentId = (site.body as { id: string }).id;
      const library = await http()
        .post(`/v1/establishments/${establishmentId}/libraries`)
        .set(account.auth)
        .send({ name: 'Cuisine' })
        .expect(201);
      libraryId = (library.body as { id: string }).id;
    });

    afterAll(async () => {
      await owner?.end();
      await app?.close();
    });

    it('dépose les médias d’intervention sous le préfixe effaçable', async () => {
      const media = await requestWithPhoto(false);
      expect(media.storageKey.startsWith('ephemeral/org/')).toBe(true);
    });

    it('efface 7 jours après l’annulation, jamais avant ni sur une demande ouverte', async () => {
      const expired = await requestWithPhoto(true);
      const recent = await requestWithPhoto(true);
      const open = await requestWithPhoto(false);
      await age(expired.id, expired.fileId, 8);
      await age(recent.id, recent.fileId, 6);
      await owner.query(
        `UPDATE app.files SET created_at = created_at - interval '30 days' WHERE id = $1`,
        [open.fileId],
      );
      expect(storage.read(expired.storageKey)).toBeDefined();

      const report = await retention.run();
      expect(report.purged).toBeGreaterThanOrEqual(1);
      expect(report.failed).toBe(0);

      // Échu : objet effacé, fiche gardée et marquée, téléchargement en 410, DTO « expired »
      expect(storage.read(expired.storageKey)).toBeUndefined();
      expect(await purgedAt(expired.fileId)).not.toBeNull();
      const gone = await http()
        .get(
          `/v1/service-requests/${expired.id}/attachments/${expired.attachmentId}/download`,
        )
        .set(account.auth)
        .expect(410);
      expect(code(gone)).toBe('media_expired');
      const detail = await http()
        .get(`/v1/service-requests/${expired.id}`)
        .set(account.auth)
        .expect(200);
      expect(
        (detail.body as { attachments: Attachment[] }).attachments[0]?.expired,
      ).toBe(true);

      // Annulée depuis 6 jours, ou encore ouverte : rien ne change
      for (const kept of [recent, open]) {
        expect(storage.read(kept.storageKey)).toBeDefined();
        expect(await purgedAt(kept.fileId)).toBeNull();
      }
      await http()
        .get(
          `/v1/service-requests/${recent.id}/attachments/${recent.attachmentId}/download`,
        )
        .set(account.auth)
        .expect(200);

      // Une seconde exécution ne retouche rien
      const firstMark = await purgedAt(expired.fileId);
      await retention.run();
      expect(await purgedAt(expired.fileId)).toEqual(firstMark);
    });

    it('ne marque pas un média dont l’effacement a échoué', async () => {
      const media = await requestWithPhoto(true);
      await age(media.id, media.fileId, 8);
      const original = storage.delete.bind(storage);
      storage.delete = (key: string) =>
        key === media.storageKey
          ? Promise.reject(new Error('refusé'))
          : original(key);
      try {
        const report = await retention.run();
        expect(report.failed).toBeGreaterThanOrEqual(1);
        expect(await purgedAt(media.fileId)).toBeNull();
        expect(storage.read(media.storageKey)).toBeDefined();
      } finally {
        storage.delete = original;
      }
      await retention.run();
      expect(await purgedAt(media.fileId)).not.toBeNull();
    });

    it('n’efface pas un fichier ancien sans préfixe : marqué expiré, objet laissé', async () => {
      const media = await requestWithPhoto(true);
      const legacyKey = media.storageKey.replace(/^ephemeral\//, '');
      await storage.save(legacyKey, PNG, 'image/png');
      await owner.query(
        'UPDATE app.files SET storage_key = $2 WHERE id = $1',
        [media.fileId, legacyKey],
      );
      await age(media.id, media.fileId, 8);
      const report = await retention.run();
      expect(report.legacyKept).toBeGreaterThanOrEqual(1);
      expect(await purgedAt(media.fileId)).not.toBeNull();
      expect(storage.read(legacyKey)).toBeDefined();
    });

    it('garde un média envoyé après la clôture, et un fichier aussi conservé ailleurs', async () => {
      // Annulée il y a 8 jours, mais le média n'a que 2 jours : il garde ses 7 jours
      const late = await requestWithPhoto(true);
      await age(late.id, late.fileId, 8);
      await owner.query(
        "UPDATE app.files SET created_at = now() - interval '2 days' WHERE id = $1",
        [late.fileId],
      );
      // Échu, mais aussi document d'équipement : jamais effacé
      const shared = await requestWithPhoto(true);
      await age(shared.id, shared.fileId, 8);
      await owner.query(
        `INSERT INTO app.equipment_documents (organization_id, equipment_id, file_id, kind, created_by)
         SELECT f.organization_id, r.equipment_id, f.id, 'PHOTO', f.uploaded_by
           FROM app.files f, app.service_requests r WHERE f.id = $1 AND r.id = $2`,
        [shared.fileId, shared.id],
      );
      await retention.run();
      for (const kept of [late, shared]) {
        expect(await purgedAt(kept.fileId)).toBeNull();
        expect(storage.read(kept.storageKey)).toBeDefined();
      }
    });

    it('les fonctions de rétention sont réservées : app_runtime ne lit pas la règle interne', async () => {
      const { rows } = await owner.query<{ allowed: boolean }>(
        `SELECT has_function_privilege('app_runtime', 'app.media_retention_candidates()', 'EXECUTE') AS allowed`,
      );
      expect(rows[0]?.allowed).toBe(false);
    });
  },
);
