import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { FileStorage } from '../src/modules/files/file-storage.js';
import { MemoryFileStorage } from '../src/modules/files/memory-file-storage.js';
import { VideoConversionService } from '../src/modules/files/video-conversion.service.js';
import {
  MemoryVideoSourceStorage,
  VideoSourceStorage,
} from '../src/modules/files/video-source-storage.js';
import {
  FAKE_VIDEO,
  HAS_FFMPEG,
  sampleVideo,
  sendVideo,
} from './video-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; auth: Auth };
type Attachment = {
  id: string;
  mime_type: string;
  status: string;
  duration_ms: number | null;
  has_poster: boolean;
  expired: boolean;
};

const code = (res: request.Response) => (res.body as { code: string }).code;

/**
 * Vidéos jointes à une demande (ADR 0026) : envoi direct au stockage en deux temps, conversion par le job
 * (ffmpeg réel s'il est installé), états, limites, cloisonnement. Ignoré sans base.
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Vidéos (e2e)', () => {
  let app: INestApplication<App>;
  let owner: pg.Client;
  let legalIds: string[];
  let account: Account;
  let libraryId: string;
  let establishmentId: string;
  let conversion: VideoConversionService;
  let sources: MemoryVideoSourceStorage;
  let storage: MemoryFileStorage;

  const http = () => request(app.getHttpServer());

  async function register(prefix: string): Promise<Account> {
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email: `${prefix}.${randomUUID()}@example.com`,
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

  /** Brouillon de demande (un équipement par brouillon : une demande ouverte au plus par équipement). */
  async function draft(): Promise<string> {
    const equipment = await http()
      .post(`/v1/libraries/${libraryId}/equipment`)
      .set(account.auth)
      .send({ custom_type_name: 'Chambre froide', thermal_class: 'COLD' })
      .expect(201);
    const created = await http()
      .post(`/v1/establishments/${establishmentId}/service-requests`)
      .set(account.auth)
      .send({
        equipment_id: (equipment.body as { id: string }).id,
        urgency: 'URGENT',
        description: 'Fuite d’eau sous l’évaporateur',
      });
    if (created.status !== 201) throw new Error(JSON.stringify(created.body));
    return (created.body as { id: string }).id;
  }

  const fileRow = async (fileId: string) =>
    (
      await owner.query<{
        media_status: string;
        storage_key: string;
        poster_storage_key: string | null;
        sha256: string | null;
        size_bytes: number;
      }>(
        `SELECT media_status, storage_key, poster_storage_key, sha256, size_bytes
           FROM app.files WHERE id = $1`,
        [fileId],
      )
    ).rows[0];

  /**
   * Plafond levé pour les tests qui ne portent pas sur lui : les fichiers e2e tournent en parallèle sur la même
   * file, et des vidéos d'autres fichiers peuvent y occuper des places (sans ffmpeg, une erreur passagère garde
   * la sienne 2 minutes).
   */
  const UNCAPPED = 1000;

  /**
   * Retire de la file les vidéos qu'un test n'a pas fait convertir : les fichiers e2e tournent en parallèle sur la
   * même file, chacun avec sa propre réserve de sources en mémoire ; une vidéo laissée en attente serait prise par
   * un autre fichier (« source absente ») et occuperait une des 3 places de conversion.
   */
  const leaveQueue = (fileIds: string[]) =>
    owner.query(
      `UPDATE app.files SET media_status = 'FAILED'
        WHERE id = ANY($1::uuid[]) AND media_status IN ('PENDING', 'PROCESSING')`,
      [fileIds],
    );

  /** Fin du délai avant reprise d'une vidéo (bail de 2 minutes après une erreur passagère). */
  const expireLease = (fileId: string) =>
    owner.query(
      `UPDATE app.video_conversions SET lease_until = now() - interval '1 second' WHERE file_id = $1`,
      [fileId],
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    conversion = app.get(VideoConversionService);
    sources = app.get(VideoSourceStorage) as MemoryVideoSourceStorage;
    storage = app.get(FileStorage) as MemoryFileStorage;
    const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
    url.searchParams.delete('schema');
    owner = new pg.Client({ connectionString: url.toString() });
    await owner.connect();
    const legal = await http().get('/v1/legal-documents/current').expect(200);
    legalIds = (legal.body as { id: string }[]).map((document) => document.id);
    account = await register('videos');
    const org = await http()
      .post('/v1/organizations')
      .set(account.auth)
      .send({ type: 'CUSTOMER', legal_name: 'Brasserie des vidéos' })
      .expect(201);
    const site = await http()
      .post(
        `/v1/organizations/${(org.body as { id: string }).id}/establishments`,
      )
      .set(account.auth)
      .send({
        name: 'Site de Paris',
        address_line1: '8 rue Montorgueil',
        postal_code: '75002',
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

  it('annonce les vidéos disponibles (45 s, 500 Mo)', async () => {
    const res = await http()
      .get('/v1/me/media-capabilities')
      .set(account.auth)
      .expect(200);
    expect(res.body).toMatchObject({
      video: { enabled: true, max_duration_s: 45, max_bytes: 524288000 },
    });
    await http().get('/v1/me/media-capabilities').expect(401);
  });

  it('refuse un type ou une taille hors limites, et une fin d’envoi sans fichier reçu', async () => {
    const id = await draft();
    const path = `/v1/service-requests/${id}/videos`;
    const refused = await http()
      .post(path)
      .set(account.auth)
      .send({
        file_name: 'a.avi',
        content_type: 'video/x-msvideo',
        size_bytes: 10,
      })
      .expect(422);
    expect(code(refused)).toBeDefined();
    await http()
      .post(path)
      .set(account.auth)
      .send({
        file_name: 'a.mov',
        content_type: 'video/quicktime',
        size_bytes: 600 * 1024 * 1024,
      })
      .expect(422);
    const prepared = await http()
      .post(path)
      .set(account.auth)
      .send({
        file_name: 'a.mov',
        content_type: 'video/quicktime',
        size_bytes: 1000,
      })
      .expect(201);
    const uploadId = (prepared.body as { upload_id: string }).upload_id;
    const early = await http()
      .post(`${path}/${uploadId}/complete`)
      .set(account.auth)
      .send({})
      .expect(409);
    expect(code(early)).toBe('video_not_uploaded');
    // Pas de pièce jointe tant que la vidéo n'est pas reçue
    const detail = await http()
      .get(`/v1/service-requests/${id}`)
      .set(account.auth)
      .expect(200);
    expect(
      (detail.body as { attachments: unknown[] }).attachments,
    ).toHaveLength(0);
  });

  it('pièce jointe en attente, puis convertie par le job : lecture et aperçu', async () => {
    const id = await draft();
    const data = HAS_FFMPEG ? sampleVideo() : FAKE_VIDEO;
    const { uploadId, complete } = await sendVideo(
      http,
      sources,
      `/v1/service-requests/${id}`,
      account.auth,
      data,
    );
    expect(complete.status).toBe(201);
    const attachment = complete.body as Attachment;
    expect(attachment).toMatchObject({
      mime_type: 'video/mp4',
      status: 'PENDING',
      duration_ms: null,
      has_poster: false,
    });
    const pending = await http()
      .get(`/v1/service-requests/${id}/attachments/${attachment.id}/download`)
      .set(account.auth)
      .expect(409);
    expect(code(pending)).toBe('media_processing');
    // Une seconde fin d'envoi ne crée pas de doublon
    const again = await http()
      .post(`/v1/service-requests/${id}/videos/${uploadId}/complete`)
      .set(account.auth)
      .send({});
    expect(again.status).toBe(409);

    await conversion.runAll({}, UNCAPPED);
    const row = await fileRow(uploadId);
    if (!HAS_FFMPEG) {
      // Sans ffmpeg : erreur passagère du job, la vidéo attend une reprise
      expect(row?.media_status).toBe('PROCESSING');
      return;
    }
    expect(row).toMatchObject({ media_status: 'READY' });
    expect(row?.sha256).toMatch(/^[0-9a-f]{64}$/);
    expect(row?.poster_storage_key).toBe(`${row?.storage_key}.poster.jpg`);
    expect(storage.read(row!.storage_key)?.subarray(4, 8).toString()).toBe(
      'ftyp',
    );
    expect(storage.read(row!.poster_storage_key!)?.subarray(0, 2)).toEqual(
      Buffer.from([0xff, 0xd8]),
    );

    const detail = await http()
      .get(`/v1/service-requests/${id}`)
      .set(account.auth)
      .expect(200);
    const ready = (detail.body as { attachments: Attachment[] }).attachments[0];
    expect(ready).toMatchObject({ status: 'READY', has_poster: true });
    expect(ready?.duration_ms).toBeGreaterThan(1500);
    const link = await http()
      .get(`/v1/service-requests/${id}/attachments/${attachment.id}/download`)
      .set(account.auth)
      .expect(200);
    const expires = new Date((link.body as { expires_at: string }).expires_at);
    // Vidéo : lien d'une heure (lecture et avance rapide sans relance)
    expect(expires.getTime() - Date.now()).toBeGreaterThan(50 * 60_000);
    await http()
      .get(
        `/v1/service-requests/${id}/attachments/${attachment.id}/download?variant=poster`,
      )
      .set(account.auth)
      .expect(200);
    await http()
      .get(
        `/v1/service-requests/${id}/attachments/${attachment.id}/download?variant=autre`,
      )
      .set(account.auth)
      .expect(422);
  }, 120_000);

  it.skipIf(!HAS_FFMPEG)(
    'source illisible : échec définitif, signalé à la lecture',
    async () => {
      const id = await draft();
      const { uploadId, complete } = await sendVideo(
        http,
        sources,
        `/v1/service-requests/${id}`,
        account.auth,
        Buffer.from('#EXTM3U\n#EXTINF:1,\nfile:///etc/passwd\n'),
      );
      expect(complete.status).toBe(201);
      await conversion.runAll({}, UNCAPPED);
      expect((await fileRow(uploadId))?.media_status).toBe('FAILED');
      const res = await http()
        .get(
          `/v1/service-requests/${id}/attachments/${(complete.body as Attachment).id}/download`,
        )
        .set(account.auth)
        .expect(409);
      expect(code(res)).toBe('media_failed');
    },
  );

  it('erreur passagère : la vidéo est reprise, puis abandonnée après 3 tentatives', async () => {
    const id = await draft();
    const { uploadId } = await sendVideo(
      http,
      sources,
      `/v1/service-requests/${id}`,
      account.auth,
      FAKE_VIDEO,
    );
    // ffmpeg introuvable : erreur du job, pas de la vidéo
    const tools = {
      ffmpeg: '/nonexistent/ffmpeg',
      ffprobe: '/nonexistent/ffprobe',
    };
    const attempts = async () =>
      (
        await owner.query<{ attempts: number }>(
          'SELECT attempts FROM app.video_conversions WHERE file_id = $1',
          [uploadId],
        )
      ).rows[0]?.attempts;
    await conversion.runAll(tools, UNCAPPED);
    expect(await attempts()).toBe(1);
    expect((await fileRow(uploadId))?.media_status).toBe('PROCESSING');
    // Pas de nouvelle tentative avant la fin du délai, même si le job repasse
    await conversion.runAll(tools, UNCAPPED);
    expect(await attempts()).toBe(1);
    for (let attempt = 2; attempt <= 3; attempt += 1) {
      await expireLease(uploadId);
      await conversion.runAll(tools, UNCAPPED);
      expect(await attempts()).toBe(attempt);
    }
    expect((await fileRow(uploadId))?.media_status).toBe('FAILED');
    // Plus jamais reprise
    await expireLease(uploadId);
    await conversion.runAll(tools, UNCAPPED);
    expect(await attempts()).toBe(3);
  });

  it('3 vidéos au plus par demande, brouillon seulement', async () => {
    const id = await draft();
    const sent: string[] = [];
    for (let index = 0; index < 3; index += 1) {
      const { complete, uploadId } = await sendVideo(
        http,
        sources,
        `/v1/service-requests/${id}`,
        account.auth,
        FAKE_VIDEO,
      );
      sent.push(uploadId);
      expect(complete.status).toBe(201);
    }
    const fourth = await http()
      .post(`/v1/service-requests/${id}/videos`)
      .set(account.auth)
      .send({
        file_name: 'b.mov',
        content_type: 'video/quicktime',
        size_bytes: 100,
      })
      .expect(409);
    expect(code(fourth)).toBe('too_many_videos');
    await leaveQueue(sent);
  });

  it('cloisonnement : une autre organisation ne prépare ni ne termine l’envoi', async () => {
    const id = await draft();
    const prepared = await http()
      .post(`/v1/service-requests/${id}/videos`)
      .set(account.auth)
      .send({
        file_name: 'c.mov',
        content_type: 'video/quicktime',
        size_bytes: 100,
      })
      .expect(201);
    const uploadId = (prepared.body as { upload_id: string }).upload_id;
    const intruder = await register('videos.intruder');
    await http()
      .post(`/v1/service-requests/${id}/videos`)
      .set(intruder.auth)
      .send({
        file_name: 'c.mov',
        content_type: 'video/quicktime',
        size_bytes: 100,
      })
      .expect(404);
    await http()
      .post(`/v1/service-requests/${id}/videos/${uploadId}/complete`)
      .set(intruder.auth)
      .send({})
      .expect(404);
    // Ni l'intrus ni le runtime ne lisent la file de conversion
    const runtimeUrl = new URL(process.env.DATABASE_URL ?? '');
    runtimeUrl.searchParams.delete('schema');
    const runtime = new pg.Client({ connectionString: runtimeUrl.toString() });
    await runtime.connect();
    try {
      await expect(
        runtime.query('SELECT * FROM app.video_conversions'),
      ).rejects.toThrow(/permission denied/);
    } finally {
      await runtime.end();
    }
  });

  it('3 conversions en cours au plus : au-delà, la vidéo attend dans la file', async () => {
    const id = await draft();
    const waiting = await sendVideo(
      http,
      sources,
      `/v1/service-requests/${id}`,
      account.auth,
      FAKE_VIDEO,
    );
    const running = await sendVideo(
      http,
      sources,
      `/v1/service-requests/${id}`,
      account.auth,
      FAKE_VIDEO,
    );
    // Les fichiers e2e tournent en parallèle sur la même base : le verrou des prises est pris avant la transaction
    // (les autres exécutions attendent), puis tout se passe dans une transaction annulée, sur une image fixe.
    await owner.query("SELECT pg_advisory_lock(hashtext('app.video_claim'))");
    await owner.query('BEGIN ISOLATION LEVEL REPEATABLE READ');
    try {
      await owner.query(
        `UPDATE app.files SET media_status = 'PENDING' WHERE id = $1`,
        [waiting.uploadId],
      );
      await owner.query(
        `UPDATE app.video_conversions SET attempts = 0, lease_until = NULL WHERE file_id = $1`,
        [waiting.uploadId],
      );
      // Une conversion en cours (exécution simulée)
      await owner.query(
        `UPDATE app.files SET media_status = 'PROCESSING' WHERE id = $1`,
        [running.uploadId],
      );
      await owner.query(
        `UPDATE app.video_conversions SET lease_until = now() + interval '10 minutes' WHERE file_id = $1`,
        [running.uploadId],
      );
      const busy =
        (
          await owner.query<{ n: number }>(
            `SELECT count(*)::integer AS n FROM app.files f
               JOIN app.video_conversions c ON c.file_id = f.id
              WHERE f.media_status = 'PROCESSING' AND f.purged_at IS NULL AND c.lease_until >= now()`,
          )
        ).rows[0]?.n ?? 0;
      expect(busy).toBeGreaterThanOrEqual(1);
      const claim = async (maxActive: number) =>
        (
          await owner.query(
            'SELECT file_id FROM app.video_claim($1::integer, $2::integer)',
            [1200, maxActive],
          )
        ).rowCount;

      // Plafond atteint : rien n'est pris, la vidéo attend
      expect(await claim(busy)).toBe(0);
      const attempts = await owner.query<{ attempts: number }>(
        'SELECT attempts FROM app.video_conversions WHERE file_id = $1',
        [waiting.uploadId],
      );
      expect(attempts.rows[0]?.attempts).toBe(0);
      // Une place libre : une seule vidéo prise, puis le plafond est de nouveau atteint
      expect(await claim(busy + 1)).toBe(1);
      expect(await claim(busy + 1)).toBe(0);
    } finally {
      await owner.query('ROLLBACK');
      await owner.query(
        "SELECT pg_advisory_unlock(hashtext('app.video_claim'))",
      );
      await leaveQueue([waiting.uploadId, running.uploadId]);
    }
  });
});
