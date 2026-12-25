import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { requestContext } from '../src/core/database/request-context.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { AssignmentsService } from '../src/modules/dispatch/assignments.service.js';
import { MediaRetentionService } from '../src/modules/files/media-retention.service.js';
import { VideoConversionService } from '../src/modules/files/video-conversion.service.js';
import {
  MemoryVideoSourceStorage,
  VideoSourceStorage,
} from '../src/modules/files/video-source-storage.js';
import { MessageHoldsService } from '../src/modules/messages/message-holds.service.js';
import { Geocoder } from '../src/modules/geocoding/geocoder.js';
import { MemoryGeocoder } from '../src/modules/geocoding/memory-geocoder.js';
import { enrollMfa } from './mfa-helper.js';
import {
  FAKE_VIDEO,
  HAS_FFMPEG,
  sampleVideo,
  sendVideo,
} from './video-helper.js';
import { PNG } from './photo-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; auth: Auth };
type Technician = Account & { profileId: string };
type Assignment = {
  id: string;
  status: string;
  travel_started_at: string | null;
  arrival: {
    status: string;
    radius_m: number;
    required_minutes: number;
    on_site_since: string | null;
    confirms_at: string | null;
    arrived_at: string | null;
    confirmed_at: string | null;
    last_distance_m: number | null;
  };
  service_request: {
    id: string;
    status: string;
    place: Record<string, string | null>;
    attachments: { id: string }[];
  };
  allowed_actions: string[];
};
const PDF = Buffer.from('%PDF-1.7\n% justificatif\n');

function randomSiret(): string {
  const digits = [
    1 + randomInt(9),
    ...Array.from({ length: 12 }, () => randomInt(10)),
  ];
  const sum = digits.reduce((total, digit, index) => {
    if (index % 2 === 0) {
      const doubled = digit * 2;
      return total + (doubled > 9 ? doubled - 9 : doubled);
    }
    return total + digit;
  }, 0);
  return [...digits, (10 - (sum % 10)) % 10].join('');
}

const randomPostalCode = (department: string) =>
  `${department}${String(100 + randomInt(800)).padStart(3, '0')}`;
const minutesFrom = (start: number, minutes: number) =>
  new Date(start + minutes * 60_000);

/**
 * Messagerie liée à une demande (F22) : fermée avant l'acceptation, ouverte pendant l'affectation (texte, photo,
 * les deux), notifications regroupées, photos lues par l'autre organisation, cloisonnement, modération des coordonnées,
 * conversation toujours ouverte après la clôture, aucun message modifiable. Ignoré sans base. Même décor que interventions.e2e-spec.ts.
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Messagerie liée à une demande (e2e)',
  () => {
    let app: INestApplication<App>;
    let assignmentsService: AssignmentsService;
    let runtime: pg.Client;
    let legalIds: string[];
    let admin: Account;
    let client: Account;
    let tech: Technician;
    let rival: Technician;
    let establishmentId: string;
    let libraryId: string;
    let typeId: string;

    const vincennes = { latitude: 48.8473, longitude: 2.4393 };
    const saintMande = { latitude: 48.8421, longitude: 2.4186 };
    const postal = {
      vincennes: randomPostalCode('94'),
      saintMande: randomPostalCode('94'),
    };
    /** Position à ~110 m de l'établissement (dans le rayon d'arrivée) */
    const near = { latitude: 48.8483, longitude: 2.4393, accuracy_m: 12 };

    const http = () => request(app.getHttpServer());
    const nextYear = `${new Date().getUTCFullYear() + 1}-12-31`;
    const code = (res: request.Response) => (res.body as { code: string }).code;

    async function register(prefix: string): Promise<Account> {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `${prefix}.${randomUUID()}@example.com`,
          password: 'Mot de passe très solide 1!',
          first_name: 'Alex',
          last_name: 'Durand',
          accepted_legal_document_ids: legalIds,
        })
        .expect(201);
      const body = res.body as { access_token: string; user: { id: string } };
      return {
        id: body.user.id,
        auth: { Authorization: `Bearer ${body.access_token}` },
      };
    }

    async function technician(prefix: string): Promise<Technician> {
      const account = await register(prefix);
      const profile = await http()
        .post('/v1/me/technician-profile')
        .set(account.auth)
        .send({
          legal_name: `Froid ${prefix}`,
          siret: randomSiret(),
          address_line1: '4 rue des Artisans',
          postal_code: postal.saintMande,
          city: 'Saint-Mandé',
        })
        .expect(201);
      const profileId = (profile.body as { id: string }).id;
      for (const [type, expiresOn] of [
        ['REGISTRATION', undefined],
        ['IDENTITY', nextYear],
        ['INSURANCE', nextYear],
      ] as const) {
        const req = http()
          .post('/v1/me/technician-profile/documents')
          .set(account.auth)
          .field('document_type', type);
        if (expiresOn) req.field('expires_on', expiresOn);
        await req
          .attach('file', PDF, {
            filename: `${type.toLowerCase()}.pdf`,
            contentType: 'application/pdf',
          })
          .expect(201);
      }
      await http()
        .post('/v1/me/technician-profile/submit')
        .set(account.auth)
        .expect(200);
      for (const action of ['start-review', 'accept'])
        await http()
          .post(`/v1/admin/technician-profiles/${profileId}/${action}`)
          .set(admin.auth)
          .send({})
          .expect(200);
      await http()
        .put('/v1/me/technician-profile/skills')
        .set(account.auth)
        .send({ category_ids: [], equipment_type_ids: [typeId] })
        .expect(200);
      await http()
        .put('/v1/me/technician-profile/service-area')
        .set(account.auth)
        .send({
          address_line1: '4 rue des Artisans',
          postal_code: postal.saintMande,
          city: 'Saint-Mandé',
          radius_km: 4,
        })
        .expect(200);
      await http()
        .put('/v1/me/technician-profile/availability')
        .set(account.auth)
        .send({ is_available: true, weekly_hours: [] })
        .expect(200);
      return { ...account, profileId };
    }

    /** Demande urgente envoyée (avec une photo), acceptée par `tech` : renvoie demande et affectation. */
    async function assignedRequest(name: string): Promise<{
      requestId: string;
      assignmentId: string;
      equipmentId: string;
    }> {
      const equipment = await http()
        .post(`/v1/libraries/${libraryId}/equipment`)
        .set(client.auth)
        .send({ equipment_type_id: typeId, name, thermal_class: 'HOT' })
        .expect(201);
      const draft = await http()
        .post(`/v1/establishments/${establishmentId}/service-requests`)
        .set(client.auth)
        .send({
          equipment_id: (equipment.body as { id: string }).id,
          urgency: 'URGENT',
          description: 'Le four ne chauffe plus',
        })
        .expect(201);
      const requestId = (draft.body as { id: string }).id;
      await http()
        .post(`/v1/service-requests/${requestId}/attachments`)
        .set(client.auth)
        .attach('file', PNG, { filename: 'panne.png' })
        .expect(201);
      await http()
        .post(`/v1/service-requests/${requestId}/submit`)
        .set(client.auth)
        .expect(200);
      const offers = (
        await http()
          .get('/v1/me/offers')
          .query({ limit: 100 })
          .set(tech.auth)
          .expect(200)
      ).body as { items: { id: string; service_request_id: string }[] };
      const offer = offers.items.find(
        (o) => o.service_request_id === requestId,
      );
      expect(offer).toBeDefined();
      // Accepter suppose d'être en ligne (2026-12-10)
      await http()
        .put('/v1/me/technician-profile/online-status')
        .set(tech.auth)
        .send({ online: true })
        .expect(200);
      await http()
        .post(`/v1/offers/${offer!.id}/accept`)
        .set(tech.auth)
        .expect(200);
      const mine = (
        await http().get('/v1/me/assignments').set(tech.auth).expect(200)
      ).body as { items: Assignment[] };
      const assignment = mine.items.find(
        (a) => a.service_request.id === requestId,
      );
      expect(assignment).toBeDefined();
      return {
        requestId,
        assignmentId: assignment!.id,
        equipmentId: (equipment.body as { id: string }).id,
      };
    }

    /** Position envoyée à une heure donnée (le délai de présence ne s'attend pas dans un test). */
    const positionAt = (assignmentId: string, at: Date) =>
      requestContext.run({ userId: tech.id }, () =>
        assignmentsService.recordPosition(assignmentId, tech.id, near, at),
      );

    const arrive = async (assignmentId: string) => {
      const start = Date.now();
      await positionAt(assignmentId, minutesFrom(start, 0));
      const arrived = await positionAt(assignmentId, minutesFrom(start, 11));
      expect(arrived.arrival.status).toBe('CONFIRMED');
    };

    const diagnose = (assignmentId: string) =>
      http()
        .post(`/v1/assignments/${assignmentId}/diagnosis`)
        .set(tech.auth)
        .send({
          cause_identified: true,
          findings: 'Résistance de sole hors service (circuit ouvert).',
        });

    const notifications = async (account: Account, type: string) =>
      (
        (
          await http()
            .get('/v1/me/notifications')
            .query({ limit: 100 })
            .set(account.auth)
            .expect(200)
        ).body as {
          items: { type: string; data: Record<string, unknown> | null }[];
        }
      ).items.filter((item) => item.type === type);

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      assignmentsService = app.get(AssignmentsService);
      const geocoder = app.get(Geocoder) as MemoryGeocoder;
      geocoder.register(postal.vincennes, vincennes);
      geocoder.register(postal.saintMande, saintMande);
      const url = new URL(process.env.DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      runtime = new pg.Client({ connectionString: url.toString() });
      await runtime.connect();

      const legal = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (legal.body as { id: string }[]).map((doc) => doc.id);
      admin = await register('f22.admin');
      await enrollMfa(http, admin.auth);
      const prisma = app.get(PrismaService);
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdmin.id },
      });

      const tree = (
        await http().get('/v1/catalog/categories').set(admin.auth).expect(200)
      ).body as { name: string; children: { id: string; name: string }[] }[];
      const cooking = tree
        .find((root) => root.name === 'Chaud')!
        .children.find((child) => child.name === 'Cuisson')!;
      typeId = (
        (
          await http()
            .post('/v1/admin/catalog/equipment-types')
            .set(admin.auth)
            .send({
              category_id: cooking.id,
              name: `Four messagerie ${randomUUID().slice(0, 8)}`,
            })
            .expect(201)
        ).body as { id: string }
      ).id;

      client = await register('f22.client');
      const organization = await http()
        .post('/v1/organizations')
        .set(client.auth)
        .send({ type: 'CUSTOMER', legal_name: 'Brasserie de Vincennes' })
        .expect(201);
      const establishment = await http()
        .post(
          `/v1/organizations/${(organization.body as { id: string }).id}/establishments`,
        )
        .set(client.auth)
        .send({
          name: 'Bistrot du Château',
          address_line1: '2 avenue de Paris',
          postal_code: postal.vincennes,
          city: 'Vincennes',
          contact_name: 'Inès Leroy',
          contact_phone: '0102030405',
          access_instructions: 'Entrée côté cour',
        })
        .expect(201);
      establishmentId = (establishment.body as { id: string }).id;
      libraryId = (
        (
          await http()
            .post(`/v1/establishments/${establishmentId}/libraries`)
            .set(client.auth)
            .send({ name: 'Cuisine' })
            .expect(201)
        ).body as { id: string }
      ).id;
      tech = await technician('f22.tech');
      rival = await technician('f22.rival');
    });

    afterAll(async () => {
      for (const account of [tech, rival].filter(Boolean))
        await http()
          .put('/v1/me/technician-profile/availability')
          .set(account.auth)
          .send({ is_available: false, weekly_hours: [] });
      await runtime?.end();
      await app.close();
    });

    type Message = {
      id: string;
      assignment_id: string;
      author_side: string;
      author_first_name: string;
      mine: boolean;
      held_until: string | null;
      body: string | null;
      photo: {
        original_name: string;
        mime_type: string;
        expired: boolean;
        status: string;
        has_poster: boolean;
      } | null;
    };
    type Conversation = {
      open: boolean;
      allowed_actions: string[];
      items: Message[];
      held: Message[];
      withdrawn: string[];
      total: number;
      unread_count: number;
    };

    const customerPath = (requestId: string) =>
      `/v1/service-requests/${requestId}/messages`;
    const technicianPath = (assignmentId: string) =>
      `/v1/assignments/${assignmentId}/messages`;
    const conversation = async (path: string, account: Account) =>
      (await http().get(path).set(account.auth).expect(200))
        .body as Conversation;

    /** Lecture directe en base sous l'identité d'un utilisateur (rôle soumis à la RLS). */
    async function asUser<T>(
      userId: string,
      run: () => Promise<T>,
    ): Promise<T> {
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          userId,
        ]);
        return await run();
      } finally {
        await runtime.query('ROLLBACK');
      }
    }

    let ids: { requestId: string; assignmentId: string };

    it('fermée tant qu’aucun technicien n’a accepté la demande', async () => {
      const equipment = await http()
        .post(`/v1/libraries/${libraryId}/equipment`)
        .set(client.auth)
        .send({ equipment_type_id: typeId, name: 'Four brouillon' })
        .expect(201);
      const draft = await http()
        .post(`/v1/establishments/${establishmentId}/service-requests`)
        .set(client.auth)
        .send({
          equipment_id: (equipment.body as { id: string }).id,
          urgency: 'URGENT',
          description: 'Le four ne chauffe plus',
        })
        .expect(201);
      const draftId = (draft.body as { id: string }).id;
      const closed = await conversation(customerPath(draftId), client);
      expect(closed).toMatchObject({
        open: false,
        allowed_actions: [],
        items: [],
        total: 0,
      });
      expect(
        code(
          await http()
            .post(customerPath(draftId))
            .set(client.auth)
            .send({ body: 'Bonjour' })
            .expect(409),
        ),
      ).toBe('conversation_closed');
    });

    it('ouverte à l’acceptation : texte, photo, notifications regroupées', async () => {
      ids = await assignedRequest('Four conversation');
      const opened = await conversation(customerPath(ids.requestId), client);
      expect(opened.open).toBe(true);
      expect(opened.allowed_actions).toEqual(['send_message']);

      const first = (
        await http()
          .post(customerPath(ids.requestId))
          .set(client.auth)
          .send({ body: '  Le code du portail est 4821.  ' })
          .expect(201)
      ).body as Message;
      expect(first).toMatchObject({
        author_side: 'CUSTOMER',
        author_first_name: 'Alex',
        mine: true,
        body: 'Le code du portail est 4821.',
        photo: null,
        assignment_id: ids.assignmentId,
      });

      const withPhoto = (
        await http()
          .post(technicianPath(ids.assignmentId))
          .set(tech.auth)
          .field('body', 'Voici la plaque signalétique')
          .attach('file', PNG, { filename: 'plaque.png' })
          .expect(201)
      ).body as Message;
      expect(withPhoto).toMatchObject({
        author_side: 'TECHNICIAN',
        mine: true,
        body: 'Voici la plaque signalétique',
      });
      expect(withPhoto.photo?.mime_type).toBe('image/png');
      const photoOnly = (
        await http()
          .post(technicianPath(ids.assignmentId))
          .set(tech.auth)
          .attach('file', PNG, { filename: 'joint.png' })
          .expect(201)
      ).body as Message;
      expect(photoOnly.body).toBeNull();

      // Contenu refusé : vide, autre chose qu'une image, trop long
      expect(
        code(
          await http()
            .post(customerPath(ids.requestId))
            .set(client.auth)
            .send({ body: '   ' })
            .expect(422),
        ),
      ).toBe('message_empty');
      expect(
        code(
          await http()
            .post(technicianPath(ids.assignmentId))
            .set(tech.auth)
            .attach('file', PDF, {
              filename: 'devis.pdf',
              contentType: 'application/pdf',
            })
            .expect(422),
        ),
      ).toBe('unsupported_file_type');
      await http()
        .post(customerPath(ids.requestId))
        .set(client.auth)
        .send({ body: 'a'.repeat(2001) })
        .expect(422);

      // Les deux côtés lisent la même conversation, dans l'ordre
      const seenByClient = await conversation(
        customerPath(ids.requestId),
        client,
      );
      expect(seenByClient.total).toBe(3);
      expect(seenByClient.items.map((m) => m.id)).toEqual([
        first.id,
        withPhoto.id,
        photoOnly.id,
      ]);
      expect(seenByClient.items.map((m) => m.mine)).toEqual([
        true,
        false,
        false,
      ]);
      const seenByTech = await conversation(
        technicianPath(ids.assignmentId),
        tech,
      );
      expect(seenByTech.open).toBe(true);
      expect(seenByTech.items.map((m) => m.mine)).toEqual([false, true, true]);

      // Photo du technicien lue par l'organisation cliente (et par lui-même)
      const link = (
        await http()
          .get(`${customerPath(ids.requestId)}/${withPhoto.id}/photo`)
          .set(client.auth)
          .expect(200)
      ).body as { url: string };
      expect(link.url).toBeTruthy();
      await http()
        .get(`${technicianPath(ids.assignmentId)}/${photoOnly.id}/photo`)
        .set(tech.auth)
        .expect(200);
      await http()
        .get(`${customerPath(ids.requestId)}/${first.id}/photo`)
        .set(client.auth)
        .expect(404);

      // Une notification pour l'autre côté (deux messages du technicien regroupés, sauf fenêtre franchie)
      const toTech = await notifications(tech, 'message.created');
      expect(toTech).toHaveLength(1);
      expect(toTech[0].data).toMatchObject({
        service_request_id: ids.requestId,
        assignment_id: ids.assignmentId,
      });
      const toClient = await notifications(client, 'message.created');
      expect(toClient.length).toBeGreaterThanOrEqual(1);
      expect(toClient.length).toBeLessThanOrEqual(2);
    });

    it('non lus : messages de l’autre côté depuis la dernière ouverture de la messagerie', async () => {
      const own = await assignedRequest('Four non lus');
      const send = (path: string, account: Account, body: string) =>
        http().post(path).set(account.auth).send({ body }).expect(201);
      await send(customerPath(own.requestId), client, 'Bonjour');
      await send(technicianPath(own.assignmentId), tech, 'J’arrive');
      await send(technicianPath(own.assignmentId), tech, 'Dans 10 minutes');
      // Ses propres messages ne comptent pas
      expect(
        (await conversation(customerPath(own.requestId), client)).unread_count,
      ).toBe(2);
      expect(
        (await conversation(technicianPath(own.assignmentId), tech))
          .unread_count,
      ).toBe(1);
      // Lire la page ne suffit pas : seule l'ouverture de la messagerie marque comme lu
      expect(
        (await conversation(customerPath(own.requestId), client)).unread_count,
      ).toBe(2);
      await http()
        .post(`${customerPath(own.requestId)}/read`)
        .set(client.auth)
        .expect(204);
      expect(
        (await conversation(customerPath(own.requestId), client)).unread_count,
      ).toBe(0);
      // La lecture de l'un ne vaut pas pour l'autre
      expect(
        (await conversation(technicianPath(own.assignmentId), tech))
          .unread_count,
      ).toBe(1);
      await send(technicianPath(own.assignmentId), tech, 'Je suis devant');
      expect(
        (await conversation(customerPath(own.requestId), client)).unread_count,
      ).toBe(1);
      await http()
        .post(`${technicianPath(own.assignmentId)}/read`)
        .set(tech.auth)
        .expect(204);
      expect(
        (await conversation(technicianPath(own.assignmentId), tech))
          .unread_count,
      ).toBe(0);
      // Cloisonnement : pas de lecture pour une conversation d'une autre organisation, ni en base
      await http()
        .post(`${technicianPath(own.assignmentId)}/read`)
        .set(rival.auth)
        .expect(404);
      await asUser(rival.id, async () => {
        const rows = await runtime.query<{ count: string }>(
          'SELECT count(*) FROM app.message_reads',
        );
        expect(rows.rows[0].count).toBe('0');
      });
      await asUser(client.id, async () => {
        const rows = await runtime.query<{ user_id: string }>(
          'SELECT user_id FROM app.message_reads',
        );
        expect(rows.rows.map((row) => row.user_id)).toEqual([client.id]);
        // Personne ne pose la lecture d'un autre
        await expect(
          runtime.query(
            `INSERT INTO app.message_reads (service_request_id, user_id, organization_id, last_read_at)
             SELECT service_request_id, $2, organization_id, now() FROM app.assignments WHERE id = $1`,
            [own.assignmentId, tech.id],
          ),
        ).rejects.toThrow(/row-level security/);
      });
    });

    it('relevés légers : nouveaux messages seuls, compteur et état de suivi (ADR 0027)', async () => {
      const own = await assignedRequest('Four relevés');
      const customer = customerPath(own.requestId);
      const technician = technicianPath(own.assignmentId);
      const trackingPath = `/v1/service-requests/${own.requestId}/tracking`;
      const tracking = async () =>
        (await http().get(trackingPath).set(client.auth).expect(200)).body as {
          status: string;
          fingerprint: string;
          unread_count: number;
          pace: string;
        };
      const send = async (path: string, account: Account, body: string) =>
        (
          (await http().post(path).set(account.auth).send({ body }).expect(201))
            .body as { id: string }
        ).id;
      const bodies = async (path: string, account: Account) =>
        (await conversation(path, account)).items.map((item) => item.body);

      const before = await tracking();
      expect(before).toMatchObject({
        status: 'ASSIGNED',
        unread_count: 0,
        pace: 'ACTIVE',
      });

      const first = await send(technician, tech, 'Premier');
      const old = await send(technician, tech, 'Deuxième');
      // Vieillis (connexion du propriétaire, hors RLS) : hors du recouvrement de 30 s, dates distinctes
      const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      const owner = new pg.Client({ connectionString: url.toString() });
      await owner.connect();
      try {
        for (const [id, minutes] of [
          [first, 10],
          [old, 5],
        ])
          await owner.query(
            'UPDATE app.service_request_messages SET created_at = created_at - make_interval(mins => $2::int) WHERE id = $1',
            [id, minutes],
          );
      } finally {
        await owner.end();
      }
      await send(technician, tech, 'Troisième');
      expect(await bodies(`${customer}?after=${old}`, client)).toEqual([
        'Deuxième',
        'Troisième',
      ]);
      expect(
        (await conversation(`${customer}?after=${old}`, client)).total,
      ).toBe(3);
      expect(await bodies(`${technician}?after=${old}`, tech)).toHaveLength(2);
      // Message inconnu (autre conversation) : tout est renvoyé ; identifiant invalide : refusé
      expect(await bodies(`${customer}?after=${randomUUID()}`, client)).toEqual(
        ['Premier', 'Deuxième', 'Troisième'],
      );
      await http().get(`${customer}?after=abc`).set(client.auth).expect(422);

      // Compteur seul, le même que celui de la conversation
      const count = async (path: string, account: Account) =>
        (
          (
            await http()
              .get(`${path}/unread-count`)
              .set(account.auth)
              .expect(200)
          ).body as { unread_count: number }
        ).unread_count;
      expect(await count(customer, client)).toBe(3);
      expect(await count(technician, tech)).toBe(0);
      // Un message change le compteur, pas l'empreinte ; un départ change l'empreinte
      expect(await tracking()).toEqual({ ...before, unread_count: 3 });
      await http().post(`${customer}/read`).set(client.auth).expect(204);
      expect((await tracking()).unread_count).toBe(0);
      await http()
        .post(`/v1/assignments/${own.assignmentId}/start-travel`)
        .set(tech.auth)
        .send({})
        .expect(200);
      expect((await tracking()).fingerprint).not.toBe(before.fingerprint);

      // Cloisonnement
      for (const path of [
        trackingPath,
        `${customer}/unread-count`,
        `${technician}/unread-count`,
      ])
        await http().get(path).set(rival.auth).expect(404);
      await http().get(trackingPath).set(tech.auth).expect(404);
    });

    it('cloisonnement : une autre organisation ne lit ni n’écrit', async () => {
      const intruder = await register('f22.intruder');
      await http()
        .get(customerPath(ids.requestId))
        .set(intruder.auth)
        .expect(404);
      await http()
        .post(customerPath(ids.requestId))
        .set(intruder.auth)
        .send({ body: 'Intrusion' })
        .expect(404);
      await http()
        .get(technicianPath(ids.assignmentId))
        .set(rival.auth)
        .expect(404);
      await http()
        .post(technicianPath(ids.assignmentId))
        .set(rival.auth)
        .send({ body: 'Intrusion' })
        .expect(404);
      // Le restaurateur ne passe pas par les routes du technicien
      await http()
        .post(technicianPath(ids.assignmentId))
        .set(client.auth)
        .send({ body: 'Mauvais côté' })
        .expect(404);
      // En base : ni messages ni photos des messages pour un tiers ou un autre technicien
      for (const outsider of [intruder.id, rival.id]) {
        await asUser(outsider, async () => {
          const messages = await runtime.query<{ count: string }>(
            'SELECT count(*) FROM app.service_request_messages',
          );
          expect(messages.rows[0].count).toBe('0');
          const files = await runtime.query<{ count: string }>(
            'SELECT count(*) FROM app.files WHERE id IN (SELECT app.message_file_ids())',
          );
          expect(files.rows[0].count).toBe('0');
        });
      }
      // Personne n'écrit pour l'autre côté, même en base
      await asUser(client.id, async () => {
        await expect(
          runtime.query(
            `INSERT INTO app.service_request_messages
               (organization_id, service_request_id, assignment_id, technician_organization_id,
                author_user_id, author_side, author_first_name, body)
             SELECT organization_id, service_request_id, id, technician_organization_id,
                    $2, 'TECHNICIAN', 'Faux', 'Message usurpé'
             FROM app.assignments WHERE id = $1`,
            [ids.assignmentId, client.id],
          ),
        ).rejects.toThrow(/row-level security/);
      });
    });

    it('vidéos des deux côtés : en préparation, puis lues par l’autre organisation (ADR 0026)', async () => {
      const video = await assignedRequest('Four vidéos');
      const sources = app.get(VideoSourceStorage) as MemoryVideoSourceStorage;
      const data = HAS_FFMPEG ? sampleVideo() : FAKE_VIDEO;
      const fromTech = await sendVideo(
        http,
        sources,
        technicianPath(video.assignmentId),
        tech.auth,
        data,
        { body: 'Voici le bruit du compresseur' },
      );
      expect(fromTech.complete.status).toBe(201);
      const message = fromTech.complete.body as Message;
      expect(message.body).toBe('Voici le bruit du compresseur');
      expect(message.photo).toMatchObject({
        mime_type: 'video/mp4',
        status: 'PENDING',
        has_poster: false,
      });
      const fromClient = await sendVideo(
        http,
        sources,
        customerPath(video.requestId),
        client.auth,
        data,
      );
      expect(fromClient.complete.status).toBe(201);
      // Une vidéo préparée par un côté ne se termine pas par l'autre
      const prepared = await http()
        .post(`${customerPath(video.requestId)}/videos`)
        .set(client.auth)
        .send({
          file_name: 'x.mov',
          content_type: 'video/quicktime',
          size_bytes: 100,
        })
        .expect(201);
      await http()
        .post(
          `${technicianPath(video.assignmentId)}/videos/${(prepared.body as { upload_id: string }).upload_id}/complete`,
        )
        .set(tech.auth)
        .send({})
        .expect(404);
      // Un tiers ne prépare rien
      await http()
        .post(`${technicianPath(video.assignmentId)}/videos`)
        .set(rival.auth)
        .send({
          file_name: 'x.mov',
          content_type: 'video/quicktime',
          size_bytes: 100,
        })
        .expect(404);

      if (!HAS_FFMPEG) return;
      // Plafond levé : d'autres fichiers e2e partagent la file (voir videos.e2e-spec.ts)
      await app.get(VideoConversionService).runAll({}, 1000);
      const view = await conversation(customerPath(video.requestId), client);
      const received = view.items.find((item) => item.id === message.id);
      expect(received?.photo).toMatchObject({
        status: 'READY',
        has_poster: true,
      });
      await http()
        .get(`${customerPath(video.requestId)}/${message.id}/photo`)
        .set(client.auth)
        .expect(200);
      await http()
        .get(
          `${customerPath(video.requestId)}/${message.id}/photo?variant=poster`,
        )
        .set(client.auth)
        .expect(200);
      await http()
        .get(`${technicianPath(video.assignmentId)}/${message.id}/photo`)
        .set(rival.auth)
        .expect(404);
    }, 120_000);

    it('jamais modifié ni supprimé', async () => {
      await asUser(client.id, async () => {
        await expect(
          runtime.query(
            "UPDATE app.service_request_messages SET body = 'modifié'",
          ),
        ).rejects.toThrow(/permission denied/);
      });
      await asUser(client.id, async () => {
        await expect(
          runtime.query('DELETE FROM app.service_request_messages'),
        ).rejects.toThrow(/permission denied/);
      });
    });

    it('refuse les coordonnées (modération automatique)', async () => {
      for (const body of [
        'Appelez-moi au 06 12 34 56 78',
        'mon e-mail : tech@exemple.fr',
        'la notice est sur www.exemple.fr',
      ])
        expect(
          code(
            await http()
              .post(technicianPath(ids.assignmentId))
              .set(tech.auth)
              .send({ body })
              .expect(422),
          ),
        ).toBe('message_contact_details');
      expect(
        code(
          await http()
            .post(customerPath(ids.requestId))
            .set(client.auth)
            .send({ body: 'Joignable sur WhatsApp' })
            .expect(422),
        ),
      ).toBe('message_contact_details');
    });

    describe('numéro de téléphone découpé en plusieurs messages', () => {
      let split: { requestId: string; assignmentId: string };
      const write = (body: string) =>
        http()
          .post(technicianPath(split.assignmentId))
          .set(tech.auth)
          .send({ body });
      const seen = () => conversation(customerPath(split.requestId), client);
      const own = () => conversation(technicianPath(split.assignmentId), tech);
      const sweep = (minutes: number) =>
        app.get(MessageHoldsService).sweep(minutesFrom(Date.now(), minutes));
      const bodies = (items: Message[]) => items.map(({ body }) => body);

      beforeAll(async () => {
        split = await assignedRequest('Four numéro découpé');
      });

      it('premier bloc envoyé, le suivant attend, le numéro complet bloque tout', async () => {
        const first = (await write('06 12').expect(201)).body as Message;
        expect(first).toMatchObject({ held_until: null });
        const second = (await write('34 56').expect(201)).body as Message;
        expect(second).toMatchObject({
          body: '34 56',
          held_until: expect.any(String) as string,
        });

        // Vu de son auteur seul, ni compté ni notifié
        expect(bodies((await own()).held)).toEqual(['34 56']);
        const other = await seen();
        expect(bodies(other.items)).toEqual(['06 12']);
        expect(other).toMatchObject({ held: [], total: 1, unread_count: 1 });
        await asUser(client.id, async () => {
          const { rows } = await runtime.query(
            'SELECT id FROM app.message_holds',
          );
          expect(rows).toEqual([]);
        });
        // Avant l'échéance, rien ne part
        await sweep(0);
        expect(bodies((await seen()).items)).toEqual(['06 12']);

        // Un message ordinaire passe pendant l'attente
        await write('Le joint est abîmé').expect(201);
        const refused = await write('78 90').expect(422);
        expect(code(refused)).toBe('message_contact_details');
        expect((await own()).held).toEqual([]);

        // Jamais envoyé, même après l'échéance, et le texte n'est pas gardé
        await sweep(10);
        expect(bodies((await seen()).items)).toEqual(['Le joint est abîmé']);
        await asUser(tech.id, async () => {
          const { rows } = await runtime.query(
            'SELECT status, body FROM app.message_holds WHERE assignment_id = $1',
            [split.assignmentId],
          );
          expect(rows).toEqual([{ status: 'BLOCKED', body: null }]);
        });
      });

      it('sans suite : le message part à l’échéance, une seule fois, non lu', async () => {
        await http()
          .post(`${customerPath(split.requestId)}/read`)
          .set(client.auth)
          .expect(204);
        const held = (await write('34 à table, 56 au bar').expect(201))
          .body as Message & { held_until: string };
        expect(held.held_until).not.toBeNull();
        await Promise.all([sweep(0.6), sweep(0.6)]);
        const { items, unread_count } = await seen();
        expect(items.filter(({ id }) => id === held.id)).toMatchObject([
          { body: '34 à table, 56 au bar', held_until: null, mine: false },
        ]);
        expect(unread_count).toBe(1);
        expect((await own()).held).toEqual([]);
      });

      it('photo avec un morceau de numéro : la photo part, la légende attend', async () => {
        split = await assignedRequest('Four numéro et photo');
        await write('06 12').expect(201);
        const sent = (
          await http()
            .post(technicianPath(split.assignmentId))
            .set(tech.auth)
            .field('body', '34 56')
            .attach('file', PNG, { filename: 'plaque.png' })
            .expect(201)
        ).body as Message;
        expect(sent).toMatchObject({ body: null, held_until: null });
        expect(sent.photo).not.toBeNull();
        expect(bodies((await own()).held)).toEqual(['34 56']);
      });

      it('morceaux déjà partis : retirés s’ils ne sont pas lus, gardés sinon', async () => {
        split = await assignedRequest('Four numéro retiré');
        const notified = async () =>
          (
            (
              await http()
                .get('/v1/me/notifications')
                .set(client.auth)
                .expect(200)
            ).body as {
              items: { type: string; data: Record<string, string> }[];
            }
          ).items.filter(
            ({ type, data }) =>
              type === 'message.created' &&
              data.service_request_id === split.requestId,
          );
        const first = (await write('06 12').expect(201)).body as Message;
        await http()
          .post(`${customerPath(split.requestId)}/read`)
          .set(client.auth)
          .expect(204);
        await write('Bonjour').expect(201);
        const second = (await write('34 56').expect(201)).body as Message;
        await sweep(0.6);
        expect(bodies((await seen()).items)).toEqual([
          '06 12',
          'Bonjour',
          '34 56',
        ]);

        // « 06 12 » a été lu : il reste. « 34 56 » ne l'était pas : retiré des deux côtés, sans compter
        await write('78 90').expect(422);
        for (const view of [await seen(), await own()]) {
          expect(bodies(view.items)).toEqual(['06 12', 'Bonjour']);
          expect(view).toMatchObject({ total: 2, withdrawn: [second.id] });
        }
        expect((await seen()).unread_count).toBe(1);
        // Un message retiré ne revient pas, un autre ne se retire pas à la main hors de cette règle
        await asUser(tech.id, async () => {
          const { rowCount } = await runtime.query(
            'UPDATE app.service_request_messages SET withdrawn_at = NULL WHERE id = $1',
            [second.id],
          );
          expect(rowCount).toBe(0);
        });
        await asUser(client.id, async () => {
          const { rowCount } = await runtime.query(
            'UPDATE app.service_request_messages SET withdrawn_at = now() WHERE id = $1',
            [first.id],
          );
          expect(rowCount).toBe(0);
        });

        // Rien de lu : tout le numéro disparaît, et la notification qui le citait ; la suivante prévient à nouveau
        split = await assignedRequest('Four numéro jamais lu');
        await write('06 12').expect(201);
        expect(await notified()).toHaveLength(1);
        await write('34 56 78 90').expect(422);
        expect((await seen()).items).toEqual([]);
        expect(await notified()).toEqual([]);
        await write('Bonjour').expect(201);
        expect(await notified()).toHaveLength(1);
      });

      it('envois simultanés : jamais le numéro entier', async () => {
        const results = await Promise.all([write('34 56'), write('78 90')]);
        expect(results.map(({ status }) => status)).toContain(422);
        await sweep(10);
        const text = bodies((await seen()).items).join(' ');
        expect(/34 56.*78 90|78 90.*34 56/.test(text)).toBe(false);
      });
    });

    it('toujours ouverte après la clôture, pour les deux côtés', async () => {
      await arrive(ids.assignmentId);
      await diagnose(ids.assignmentId).expect(201);
      await http()
        .post(`/v1/assignments/${ids.assignmentId}/close`)
        .set(tech.auth)
        .expect(200);

      const customerView = await conversation(
        customerPath(ids.requestId),
        client,
      );
      expect(customerView).toMatchObject({
        open: true,
        allowed_actions: ['send_message'],
        total: 3,
      });
      const technicianView = await conversation(
        technicianPath(ids.assignmentId),
        tech,
      );
      expect(technicianView).toMatchObject({
        open: true,
        allowed_actions: ['send_message'],
        total: 3,
      });
      await http()
        .post(customerPath(ids.requestId))
        .set(client.auth)
        .send({ body: 'Une question sur la garantie de la pièce' })
        .expect(201);
      await http()
        .post(technicianPath(ids.assignmentId))
        .set(tech.auth)
        .send({ body: 'La pièce est garantie un an' })
        .expect(201);
      // Destinataire de la notification : le créateur de la demande, que le technicien ne lit plus sous RLS
      await asUser(tech.id, async () => {
        const { rows } = await runtime.query(
          'SELECT app.completed_assignment_request_creator($1) AS creator',
          [ids.assignmentId],
        );
        expect(rows[0].creator).toBe(client.id);
      });
      await asUser(client.id, async () => {
        const { rows } = await runtime.query(
          'SELECT app.completed_assignment_request_creator($1) AS creator',
          [ids.assignmentId],
        );
        expect(rows[0].creator).toBeNull();
      });
      expect(
        (await conversation(customerPath(ids.requestId), client)).total,
      ).toBe(5);
      // Les photos restent lisibles par les deux côtés
      const photoId = technicianView.items.find((m) => m.photo)!.id;
      await http()
        .get(`${customerPath(ids.requestId)}/${photoId}/photo`)
        .set(client.auth)
        .expect(200);
      await http()
        .get(`${technicianPath(ids.assignmentId)}/${photoId}/photo`)
        .set(tech.auth)
        .expect(200);
    });

    it('photos effacées 7 jours après la clôture ; une photo envoyée après garde ses 7 jours (ADR 0025)', async () => {
      // Photo envoyée après la clôture, aujourd'hui
      const late = (
        await http()
          .post(customerPath(ids.requestId))
          .set(client.auth)
          .attach('file', PNG, { filename: 'apres-cloture.png' })
          .expect(201)
      ).body as Message;
      const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      const owner = new pg.Client({ connectionString: url.toString() });
      await owner.connect();
      try {
        // Clôture il y a 8 jours ; seules les photos envoyées avant la clôture vieillissent avec elle
        await owner.query(
          "UPDATE app.service_request_status_history SET occurred_at = occurred_at - interval '8 days' WHERE service_request_id = $1",
          [ids.requestId],
        );
        await owner.query(
          `UPDATE app.files SET created_at = created_at - interval '8 days'
            WHERE id IN (SELECT file_id FROM app.service_request_messages
                          WHERE service_request_id = $1 AND file_id IS NOT NULL AND id <> $2)`,
          [ids.requestId, late.id],
        );
      } finally {
        await owner.end();
      }
      await app.get(MediaRetentionService).run();

      const view = await conversation(customerPath(ids.requestId), client);
      const photos = view.items.filter((message) => message.photo);
      expect(photos.length).toBeGreaterThanOrEqual(3);
      for (const message of photos)
        expect(message.photo?.expired).toBe(message.id !== late.id);
      const old = photos.find((message) => message.id !== late.id)!;
      expect(
        code(
          await http()
            .get(`${technicianPath(ids.assignmentId)}/${old.id}/photo`)
            .set(tech.auth)
            .expect(410),
        ),
      ).toBe('media_expired');
      await http()
        .get(`${customerPath(ids.requestId)}/${late.id}/photo`)
        .set(client.auth)
        .expect(200);
    });
  },
);
