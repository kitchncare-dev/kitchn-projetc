import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import nodeHttp from 'node:http';
import type { AddressInfo } from 'node:net';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { EventBus } from '../src/core/events/event-bus.js';
import { EventStreams } from '../src/modules/events/event-streams.js';
import { Geocoder } from '../src/modules/geocoding/geocoder.js';
import { MemoryGeocoder } from '../src/modules/geocoding/memory-geocoder.js';
import { enrollMfa } from './mfa-helper.js';
import { PNG } from './photo-helper.js';
import { verifyEmail } from './verify-email-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; auth: Auth };
type Technician = Account & { profileId: string };
type Assignment = {
  id: string;
  status: string;
  service_request: {
    id: string;
  };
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

type Change = { type: string; id?: string };

/**
 * Temps réel (ADR 0027) : flux SSE, qui reçoit quoi, isolation entre organisations et établissements, repli. Sans
 * Redis : diffusion dans le processus (la diffusion Redis est testée à part). Ignoré sans base.
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Temps réel (e2e)', () => {
  let app: INestApplication<App>;
  let port: number;
  let customerOrganizationId: string;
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
  const http = () => request(app.getHttpServer());
  const nextYear = `${new Date().getUTCFullYear() + 1}-12-31`;

  async function register(
    prefix: string,
    email = `${prefix}.${randomUUID()}@example.com`,
  ): Promise<Account> {
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email,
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
    const offer = offers.items.find((o) => o.service_request_id === requestId);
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

  beforeAll(async () => {
    vi.stubEnv('REALTIME_ENABLED', 'true');
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.listen(0);
    port = (
      app.getHttpServer() as unknown as { address(): AddressInfo }
    ).address().port;
    const geocoder = app.get(Geocoder) as MemoryGeocoder;
    geocoder.register(postal.vincennes, vincennes);
    geocoder.register(postal.saintMande, saintMande);
    const legal = await http().get('/v1/legal-documents/current').expect(200);
    legalIds = (legal.body as { id: string }[]).map((doc) => doc.id);
    admin = await register('sse.admin');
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
            name: `Four temps réel ${randomUUID().slice(0, 8)}`,
          })
          .expect(201)
      ).body as { id: string }
    ).id;

    client = await register('sse.client');
    const organization = await http()
      .post('/v1/organizations')
      .set(client.auth)
      .send({ type: 'CUSTOMER', legal_name: 'Brasserie de Vincennes' })
      .expect(201);
    customerOrganizationId = (organization.body as { id: string }).id;
    const establishment = await http()
      .post(`/v1/organizations/${customerOrganizationId}/establishments`)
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
    tech = await technician('sse.tech');
    rival = await technician('sse.rival');
  });

  afterAll(async () => {
    for (const account of [tech, rival].filter(Boolean))
      await http()
        .put('/v1/me/technician-profile/availability')
        .set(account.auth)
        .send({ is_available: false, weekly_hours: [] });
    await app.close();
    vi.unstubAllEnvs();
  });

  const opened: { close(): void }[] = [];
  afterEach(() => {
    for (const stream of opened.splice(0)) stream.close();
  });

  /** Ouvre le flux d'une personne et garde ce qu'il annonce. */
  async function listen(account: Account) {
    const changes: Change[] = [];
    let ended = false;
    const status = await new Promise<number>((resolve, reject) => {
      const req = nodeHttp.get(
        { port, path: '/v1/me/events', headers: account.auth },
        (res) => {
          res.setEncoding('utf8');
          let buffer = '';
          res.on('data', (chunk: string) => {
            buffer += chunk;
            const frames = buffer.split('\n\n');
            buffer = frames.pop() ?? '';
            for (const frame of frames) {
              if (frame.includes('event: ready')) resolve(200);
              const data = /event: change\ndata: (.*)/.exec(frame)?.[1];
              if (data) changes.push(JSON.parse(data) as Change);
            }
          });
          res.on('error', () => (ended = true));
          res.on('close', () => (ended = true));
          if (res.statusCode !== 200) resolve(res.statusCode ?? 0);
        },
      );
      req.on('error', reject);
      opened.push({ close: () => req.destroy() });
    });
    return {
      status,
      changes,
      ended: () => ended,
      has: (type: string, id?: string) =>
        changes.some((c) => c.type === type && c.id === id),
      clear: () => changes.splice(0),
    };
  }

  it('chaque côté reçoit son identifiant, les autres organisations rien', async () => {
    const own = await assignedRequest('Four flux');
    const [customer, technicianSide, other, stranger] = await Promise.all([
      listen(client),
      listen(tech),
      listen(rival),
      listen(await register('sse.stranger')),
    ]);
    await http()
      .post(`/v1/assignments/${own.assignmentId}/start-travel`)
      .set(tech.auth)
      .send({})
      .expect(200);
    await vi.waitFor(() => {
      expect(customer.has('request.changed', own.requestId)).toBe(true);
      expect(customer.has('notifications.changed')).toBe(true);
      expect(technicianSide.has('assignment.changed', own.assignmentId)).toBe(
        true,
      );
    });
    // Aucun identifiant de l'autre côté, aucune donnée en plus
    expect(JSON.stringify(customer.changes)).not.toContain(own.assignmentId);
    expect(JSON.stringify(technicianSide.changes)).not.toContain(own.requestId);
    for (const change of [...customer.changes, ...technicianSide.changes])
      expect(Object.keys(change).every((k) => ['type', 'id'].includes(k))).toBe(
        true,
      );

    customer.clear();
    technicianSide.clear();
    await http()
      .post(`/v1/service-requests/${own.requestId}/messages`)
      .set(client.auth)
      .send({ body: 'Entrée par la cour' })
      .expect(201);
    await vi.waitFor(() => {
      expect(customer.has('conversation.changed', own.requestId)).toBe(true);
      expect(technicianSide.has('conversation.changed', own.assignmentId)).toBe(
        true,
      );
    });
    expect(customer.has('request.changed', own.requestId)).toBe(false);

    // Lire, envoyer une position ou échouer n'annonce rien
    customer.clear();
    technicianSide.clear();
    await http()
      .post(`/v1/assignments/${own.assignmentId}/messages/read`)
      .set(tech.auth)
      .expect(204);
    await http()
      .post(`/v1/assignments/${own.assignmentId}/start-travel`)
      .set(tech.auth)
      .send({})
      .expect(409);
    expect(customer.changes).toEqual([]);
    expect(technicianSide.changes).toEqual([]);

    expect(JSON.stringify([...other.changes, ...stranger.changes])).not.toMatch(
      new RegExp(`${own.requestId}|${own.assignmentId}`),
    );
    expect(stranger.changes).toEqual([]);
  });

  it('proposition reçue, puis désistement : annoncés aux techniciens concernés', async () => {
    const [technicianSide, customer] = await Promise.all([
      listen(tech),
      listen(client),
    ]);
    const own = await assignedRequest('Four propositions');
    await vi.waitFor(() => {
      expect(technicianSide.has('offers.changed')).toBe(true);
      expect(technicianSide.has('assignment.changed', own.assignmentId)).toBe(
        true,
      );
      expect(customer.has('request.changed', own.requestId)).toBe(true);
    });
    technicianSide.clear();
    await http()
      .post(`/v1/assignments/${own.assignmentId}/withdraw`)
      .set(tech.auth)
      .expect((res) => expect(res.status).toBeLessThan(300));
    // Affectation terminée à l'instant : le technicien est encore prévenu
    await vi.waitFor(() =>
      expect(technicianSide.has('assignment.changed', own.assignmentId)).toBe(
        true,
      ),
    );
  });

  it('membre limité à un autre établissement : rien, puis tout une fois l’établissement attribué', async () => {
    const own = await assignedRequest('Four restreint');
    const email = `sse.staff.${randomUUID()}@example.com`;
    const staff = await register('sse.staff', email);
    const invitation = await http()
      .post(`/v1/organizations/${customerOrganizationId}/invitations`)
      .set(client.auth)
      .send({ email, role: 'CUSTOMER_EMPLOYEE' })
      .expect(201);
    await verifyEmail(app, email);
    await http()
      .post(`/v1/invitations/${(invitation.body as { id: string }).id}/accept`)
      .set(staff.auth)
      .expect(200);
    const before = await listen(staff);
    expect(before.status).toBe(200);
    const customer = await listen(client);
    const post = (body: string) =>
      http()
        .post(`/v1/assignments/${own.assignmentId}/messages`)
        .set(tech.auth)
        .send({ body })
        .expect(201);
    await post('Je pars');
    await vi.waitFor(() =>
      expect(customer.has('conversation.changed', own.requestId)).toBe(true),
    );
    expect(before.changes).toEqual([]);

    await http()
      .put(`/v1/establishments/${establishmentId}/members`)
      .set(client.auth)
      .send({ user_ids: [staff.id] })
      .expect(200);
    const after = await listen(staff);
    await post('J’arrive');
    await vi.waitFor(() =>
      expect(after.has('conversation.changed', own.requestId)).toBe(true),
    );
  });

  it('sans connexion : 401 ; trop de flux : le plus ancien laisse sa place ; diffusion coupée : 204 ; fermés avec le navigateur', async () => {
    await http().get('/v1/me/events').expect(401);
    const streams = app.get(EventStreams);
    await vi.waitFor(() => expect(streams.size).toBe(0));
    const many = await Promise.all(
      Array.from({ length: 8 }, () => listen(client)),
    );
    expect(many.map((stream) => stream.status)).toEqual(Array(8).fill(200));
    // Le 9e remplace le plus ancien : une page rechargée n'est jamais condamnée aux relevés
    expect((await listen(client)).status).toBe(200);
    await vi.waitFor(() => expect(streams.size).toBe(8));
    expect((await listen(tech)).status).toBe(200);

    const ready = vi.spyOn(app.get(EventBus), 'ready').mockReturnValue(false);
    expect((await listen(rival)).status).toBe(204);
    ready.mockRestore();

    for (const stream of opened.splice(0)) stream.close();
    await vi.waitFor(() => expect(streams.size).toBe(0));
  });
});
