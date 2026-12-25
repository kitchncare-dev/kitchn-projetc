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
import { Geocoder } from '../src/modules/geocoding/geocoder.js';
import { MemoryGeocoder } from '../src/modules/geocoding/memory-geocoder.js';
import { QuotesService } from '../src/modules/quotes/quotes.service.js';
import { enrollMfa } from './mfa-helper.js';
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
type Slot = { id: string; starts_at: string; ends_at: string };
type Quote = {
  id: string;
  status: string;
  version: {
    number: number;
    immediate_available: boolean;
    lines: { quantity: number; total_cents: number }[];
    slots: Slot[];
    subtotal_cents: number;
    vat_cents: number;
    total_cents: number;
    travel_fee_cents: number;
    total_with_travel_fee_cents: number;
  };
  decision_deadline: string;
  scheduling_deadline: string | null;
  chosen_slot: Slot | null;
  customer_slot: { starts_at: string; ends_at: string } | null;
  travel_fee_included: boolean | null;
  history: {
    from_status: string | null;
    to_status: string;
    actor_user_id: string | null;
  }[];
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
const hoursAhead = (hours: number) =>
  new Date(Date.now() + hours * 3_600_000).toISOString();

/**
 * Sur place (F14 suite, F15) : affectation vue par le technicien, départ, arrivée validée par géolocalisation
 * (10 min à 200 m), rapport de diagnostic, devis (lignes, créneaux), choix du restaurateur, délais (15 min,
 * 48 h), réouverture, nouvelle version, créneau choisi ; cloisonnement. Ignoré sans base.
 *
 * Établissement à Vincennes (94) ; techniciens à Saint-Mandé (~1,5 km), compétents sur un type d'équipement
 * propre à ce passage.
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Sur place : arrivée, diagnostic et devis (e2e)',
  () => {
    let app: INestApplication<App>;
    let assignmentsService: AssignmentsService;
    let quotesService: QuotesService;
    let runtime: pg.Client;
    let legalIds: string[];
    let admin: Account;
    let client: Account;
    let clientOrgId: string;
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
    /** Positions : à ~110 m (dans le rayon) et à ~1,1 km de l'établissement */
    const near = { latitude: 48.8483, longitude: 2.4393, accuracy_m: 12 };
    const away = { latitude: 48.8573, longitude: 2.4393, accuracy_m: 12 };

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
    async function assignedRequest(
      name: string,
    ): Promise<{ requestId: string; assignmentId: string }> {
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
      return { requestId, assignmentId: assignment!.id };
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

    const quoteBody = (immediate: boolean) => ({
      immediate_available: immediate,
      note: 'Pièce en stock dans le véhicule',
      lines: [
        {
          kind: 'PART',
          label: 'Résistance de sole 3 kW',
          quantity: 1,
          unit_price_cents: 12_550,
          vat_rate_bp: 2000,
        },
        {
          kind: 'LABOR',
          label: 'Main-d’œuvre',
          quantity: 1.5,
          unit_price_cents: 6000,
          vat_rate_bp: 2000,
        },
      ],
      slots: [
        { starts_at: hoursAhead(24), ends_at: hoursAhead(26) },
        { starts_at: hoursAhead(48), ends_at: hoursAhead(50) },
      ],
    });

    const diagnose = (assignmentId: string) =>
      http()
        .post(`/v1/assignments/${assignmentId}/diagnosis`)
        .set(tech.auth)
        .send({
          cause_identified: true,
          findings: 'Résistance de sole hors service (circuit ouvert).',
        });

    const clientQuote = async (requestId: string) =>
      (
        await http()
          .get(`/v1/service-requests/${requestId}/quote`)
          .set(client.auth)
          .expect(200)
      ).body as Quote;

    const notifications = async (account: Account, type: string) =>
      (
        (
          await http()
            .get('/v1/me/notifications')
            .query({ limit: 100 })
            .set(account.auth)
            .expect(200)
        ).body as {
          items: {
            type: string;
            body: string;
            data: Record<string, unknown> | null;
          }[];
        }
      ).items.filter((item) => item.type === type);

    const audited = async (action: string) =>
      (
        (
          await http()
            .get('/v1/admin/audit-logs')
            .query({ action, limit: 100 })
            .set(admin.auth)
            .expect(200)
        ).body as { items: { resource_id: string | null }[] }
      ).items.map((item) => item.resource_id);

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      assignmentsService = app.get(AssignmentsService);
      quotesService = app.get(QuotesService);
      const geocoder = app.get(Geocoder) as MemoryGeocoder;
      geocoder.register(postal.vincennes, vincennes);
      geocoder.register(postal.saintMande, saintMande);
      const url = new URL(process.env.DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      runtime = new pg.Client({ connectionString: url.toString() });
      await runtime.connect();

      const legal = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (legal.body as { id: string }[]).map((doc) => doc.id);
      admin = await register('onsite.admin');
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
              name: `Four sur place ${randomUUID().slice(0, 8)}`,
            })
            .expect(201)
        ).body as { id: string }
      ).id;

      client = await register('onsite.client');
      const organization = await http()
        .post('/v1/organizations')
        .set(client.auth)
        .send({ type: 'CUSTOMER', legal_name: 'Bistrot de Vincennes' })
        .expect(201);
      clientOrgId = (organization.body as { id: string }).id;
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
      // Photo d'accès : une image seulement, remplaçable, lien de lecture pour l'organisation
      expect(
        code(
          await http()
            .put(`/v1/establishments/${establishmentId}/access-photo`)
            .set(client.auth)
            .attach('file', PDF, { filename: 'plan.pdf' })
            .expect(422),
        ),
      ).toBe('unsupported_file_type');
      expect(
        (establishment.body as { has_access_photo: boolean }).has_access_photo,
      ).toBe(false);
      for (const name of ['entree.png', 'accueil.png']) {
        const withPhoto = await http()
          .put(`/v1/establishments/${establishmentId}/access-photo`)
          .set(client.auth)
          .attach('file', PNG, { filename: name })
          .expect(200);
        expect(
          (withPhoto.body as { has_access_photo: boolean }).has_access_photo,
        ).toBe(true);
      }
      const ownLink = await http()
        .get(`/v1/establishments/${establishmentId}/access-photo`)
        .set(client.auth)
        .expect(200);
      expect((ownLink.body as { url: string }).url).toBeTruthy();
      libraryId = (
        (
          await http()
            .post(`/v1/establishments/${establishmentId}/libraries`)
            .set(client.auth)
            .send({ name: 'Cuisine' })
            .expect(201)
        ).body as { id: string }
      ).id;
      tech = await technician('onsite.tech');
      rival = await technician('onsite.rival');
    });

    /** Échéance d'un devis reculée (connexion du propriétaire, hors RLS) : délais testés sans avancer l'horloge. */
    async function backdateQuote(
      quoteId: string,
      column: 'decision_deadline' | 'scheduling_deadline',
      at: Date,
    ) {
      const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      const owner = new pg.Client({ connectionString: url.toString() });
      await owner.connect();
      try {
        // Nom de colonne choisi parmi deux valeurs fixes ; valeurs paramétrées
        await owner.query(
          column === 'decision_deadline'
            ? 'UPDATE app.quotes SET decision_deadline = $1 WHERE id = $2'
            : 'UPDATE app.quotes SET scheduling_deadline = $1 WHERE id = $2',
          [at, quoteId],
        );
      } finally {
        await owner.end();
      }
    }

    afterAll(async () => {
      for (const account of [tech, rival].filter(Boolean))
        await http()
          .put('/v1/me/technician-profile/availability')
          .set(account.auth)
          .send({ is_available: false, weekly_hours: [] });
      await runtime?.end();
      await app.close();
    });

    let requestA: string;
    let assignmentA: string;

    it('le technicien affecté voit la demande complète ; personne d’autre', async () => {
      ({ requestId: requestA, assignmentId: assignmentA } =
        await assignedRequest('Four à sole'));
      const detail = (
        await http()
          .get(`/v1/assignments/${assignmentA}`)
          .set(tech.auth)
          .expect(200)
      ).body as Assignment;
      expect(detail).toMatchObject({
        status: 'ACTIVE',
        travel_started_at: null,
        arrival: {
          status: 'NOT_ON_SITE',
          radius_m: expect.any(Number) as number,
          required_minutes: expect.any(Number) as number,
        },
        service_request: {
          status: 'ASSIGNED',
          place: {
            name: 'Bistrot du Château',
            address_line1: '2 avenue de Paris',
            contact_phone: '0102030405',
            access_instructions: 'Entrée côté cour',
            has_access_photo: true,
          },
        },
        allowed_actions: [
          'start_travel',
          'send_position',
          'enter_start_code',
          'withdraw',
        ],
      });
      const [attachment] = detail.service_request.attachments;
      const link = await http()
        .get(
          `/v1/assignments/${assignmentA}/attachments/${attachment.id}/download`,
        )
        .set(tech.auth)
        .expect(200);
      expect((link.body as { url: string }).url).toBeTruthy();
      const photo = await http()
        .get(`/v1/assignments/${assignmentA}/access-photo`)
        .set(tech.auth)
        .expect(200);
      expect((photo.body as { url: string }).url).toBeTruthy();
      await http()
        .get(`/v1/assignments/${assignmentA}/access-photo`)
        .set(rival.auth)
        .expect(404);
      // Le technicien ne lit pas la fiche de l'établissement elle-même
      expect(
        (
          await http()
            .get(`/v1/establishments/${establishmentId}/access-photo`)
            .set(tech.auth)
        ).status,
      ).toBeGreaterThanOrEqual(403);
      // Photo retirée de la fiche : la demande déjà envoyée la garde
      const removed = await http()
        .delete(`/v1/establishments/${establishmentId}/access-photo`)
        .set(client.auth)
        .expect(200);
      expect(
        (removed.body as { has_access_photo: boolean }).has_access_photo,
      ).toBe(false);
      await http()
        .get(`/v1/establishments/${establishmentId}/access-photo`)
        .set(client.auth)
        .expect(404);
      await http()
        .get(`/v1/assignments/${assignmentA}/access-photo`)
        .set(tech.auth)
        .expect(200);

      // Ni le restaurateur (route du technicien), ni le concurrent
      await http()
        .get(`/v1/assignments/${assignmentA}`)
        .set(client.auth)
        .expect(404);
      await http()
        .get(`/v1/assignments/${assignmentA}`)
        .set(rival.auth)
        .expect(404);
      await http()
        .get(`/v1/service-requests/${requestA}`)
        .set(rival.auth)
        .expect(404);
      // Le technicien n'utilise pas les routes du restaurateur
      await http()
        .get(`/v1/service-requests/${requestA}`)
        .set(tech.auth)
        .expect(404);
    });

    it('départ puis arrivée : 10 minutes à 200 m au plus, une sortie du rayon remet à zéro', async () => {
      await http()
        .post(`/v1/assignments/${assignmentA}/diagnosis`)
        .set(tech.auth)
        .send({ cause_identified: false, findings: 'Trop tôt' })
        .expect(409);
      await http()
        .post(`/v1/assignments/${assignmentA}/start-travel`)
        .set(rival.auth)
        .expect(404);
      const started = await http()
        .post(`/v1/assignments/${assignmentA}/start-travel`)
        .set(tech.auth)
        .expect(200);
      expect((started.body as Assignment).allowed_actions).toEqual([
        'send_position',
        'enter_start_code',
        'withdraw',
      ]);
      // R24 : arrivée prévue dès le départ (trajet estimé + marge d'au moins 15 min)
      const expected = (
        started.body as { lateness: { expected_arrival_at: string } }
      ).lateness.expected_arrival_at;
      expect(new Date(expected).getTime()).toBeGreaterThanOrEqual(
        Date.now() + 14 * 60_000,
      );
      expect(
        code(
          await http()
            .post(`/v1/assignments/${assignmentA}/start-travel`)
            .set(tech.auth)
            .expect(409),
        ),
      ).toBe('travel_already_started');
      expect(
        await notifications(client, 'service_request.technician_on_the_way'),
      ).toHaveLength(1);

      await http()
        .post(`/v1/assignments/${assignmentA}/positions`)
        .set(tech.auth)
        .send({ latitude: 91, longitude: 2 })
        .expect(422);
      const far = (
        await http()
          .post(`/v1/assignments/${assignmentA}/positions`)
          .set(tech.auth)
          .send(away)
          .expect(200)
      ).body as Assignment;
      expect(far.arrival).toMatchObject({
        status: 'NOT_ON_SITE',
        on_site_since: null,
      });
      expect(far.arrival.last_distance_m).toBeGreaterThan(1000);
      const checking = (
        await http()
          .post(`/v1/assignments/${assignmentA}/positions`)
          .set(tech.auth)
          .send(near)
          .expect(200)
      ).body as Assignment;
      expect(checking.arrival.status).toBe('CHECKING');
      expect(checking.arrival.confirms_at).not.toBeNull();
      // Simple passage : sortie du rayon avant 10 minutes
      const left = (
        await http()
          .post(`/v1/assignments/${assignmentA}/positions`)
          .set(tech.auth)
          .send(away)
          .expect(200)
      ).body as Assignment;
      expect(left.arrival.status).toBe('NOT_ON_SITE');

      const start = Date.now();
      expect(
        (await positionAt(assignmentA, minutesFrom(start, 0))).arrival.status,
      ).toBe('CHECKING');
      expect(
        (await positionAt(assignmentA, minutesFrom(start, 9))).arrival.status,
      ).toBe('CHECKING');
      const arrived = await positionAt(assignmentA, minutesFrom(start, 10));
      expect(arrived).toMatchObject({
        arrival: {
          status: 'CONFIRMED',
          last_distance_m: expect.any(Number) as number,
        },
        service_request: { status: 'IN_PROGRESS' },
        allowed_actions: [],
      });
      expect(
        code(
          await http()
            .post(`/v1/assignments/${assignmentA}/positions`)
            .set(tech.auth)
            .send(near)
            .expect(409),
        ),
      ).toBe('already_arrived');

      const seen = (
        await http()
          .get(`/v1/service-requests/${requestA}`)
          .set(client.auth)
          .expect(200)
      ).body as {
        status: string;
        allowed_actions: string[];
        assignment: {
          arrived_at: string | null;
          travel_started_at: string | null;
        };
      };
      expect(seen.status).toBe('IN_PROGRESS');
      expect(seen.assignment.arrived_at).not.toBeNull();
      expect(seen.assignment.travel_started_at).not.toBeNull();
      expect(seen.allowed_actions).toEqual([]);
      expect(
        await notifications(client, 'service_request.technician_arrived'),
      ).toHaveLength(1);
      expect(await audited('assignment.arrived')).toContain(assignmentA);
      expect(await audited('assignment.created')).toContain(assignmentA);
    });

    it('code de démarrage : lu par le restaurateur seul, arrivée sans attendre, usage unique, blocage et renouvellement', async () => {
      const { requestId, assignmentId } = await assignedRequest('Four à code');
      type StartCodeView = {
        start_code: {
          code: string;
          locked: boolean;
          purpose: string;
          allowed_actions: string[];
        } | null;
      };
      const view = async () =>
        (
          (
            await http()
              .get(`/v1/service-requests/${requestId}/start-code`)
              .set(client.auth)
              .expect(200)
          ).body as StartCodeView
        ).start_code;
      const first = await view();
      expect(first).toMatchObject({
        locked: false,
        purpose: 'ARRIVAL',
        presence_minutes: expect.any(Number),
        allowed_actions: ['renew'],
      });
      expect(first!.code).toMatch(/^[0-9]{4}$/);
      // Ni le technicien ni un autre restaurateur ne le lisent
      await http()
        .get(`/v1/service-requests/${requestId}/start-code`)
        .set(tech.auth)
        .expect(404);
      await http()
        .get(`/v1/service-requests/${requestId}/start-code`)
        .set(rival.auth)
        .expect(404);
      const mission = await http()
        .get(`/v1/assignments/${assignmentId}`)
        .set(tech.auth)
        .expect(200);
      expect(JSON.stringify(mission.body)).not.toContain(`"${first!.code}"`);
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          tech.id,
        ]);
        const rows = await runtime.query<{ count: string }>(
          'SELECT count(*) FROM app.assignment_start_codes',
        );
        expect(rows.rows[0].count).toBe('0');
      } finally {
        await runtime.query('ROLLBACK');
      }

      const withCode = (account: Account, value: string) =>
        http()
          .post(`/v1/assignments/${assignmentId}/arrival-code`)
          .set(account.auth)
          .send({ code: value });
      expect(code(await withCode(tech, '12a4').expect(422))).toBe(
        'validation_error',
      );
      await withCode(rival, first!.code).expect(404);
      const wrong = first!.code === '0000' ? '1111' : '0000';
      for (let i = 0; i < 4; i += 1)
        expect(code(await withCode(tech, wrong).expect(422))).toBe(
          'start_code_invalid',
        );
      expect(code(await withCode(tech, wrong).expect(409))).toBe(
        'start_code_locked',
      );
      // Bloqué : même le bon code est refusé, jusqu'au renouvellement
      expect(code(await withCode(tech, first!.code).expect(409))).toBe(
        'start_code_locked',
      );
      expect(await view()).toMatchObject({ locked: true });
      await http()
        .post(`/v1/service-requests/${requestId}/start-code/renew`)
        .set(rival.auth)
        .expect(404);
      const renewed = (
        (
          await http()
            .post(`/v1/service-requests/${requestId}/start-code/renew`)
            .set(client.auth)
            .expect(200)
        ).body as StartCodeView
      ).start_code!;
      expect(renewed.locked).toBe(false);

      const arrived = (await withCode(tech, renewed.code).expect(200))
        .body as Assignment & { arrival: { method: string | null } };
      expect(arrived).toMatchObject({
        arrival: { status: 'CONFIRMED', method: 'CODE' },
        service_request: { status: 'IN_PROGRESS' },
        allowed_actions: [],
      });
      expect(code(await withCode(tech, renewed.code).expect(409))).toBe(
        'already_arrived',
      );
      // Arrivé sans intervention planifiée : plus de code à donner, plus de renouvellement
      expect(await view()).toBeNull();
      expect(
        code(
          await http()
            .post(`/v1/service-requests/${requestId}/start-code/renew`)
            .set(client.auth)
            .expect(409),
        ),
      ).toBe('start_code_not_needed');
      const seen = (
        await http()
          .get(`/v1/service-requests/${requestId}`)
          .set(client.auth)
          .expect(200)
      ).body as { status: string; assignment: { arrived_at: string | null } };
      expect(seen.status).toBe('IN_PROGRESS');
      expect(seen.assignment.arrived_at).not.toBeNull();
      expect(
        (await notifications(client, 'service_request.technician_arrived'))
          .length,
      ).toBeGreaterThanOrEqual(1);
      expect(await audited('assignment.arrived')).toContain(assignmentId);
      // Usage unique : le code utilisé a été remplacé (lu par le restaurateur, sous RLS)
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          client.id,
        ]);
        const stored = await runtime.query<{ code: string }>(
          'SELECT code FROM app.assignment_start_codes WHERE assignment_id = $1',
          [assignmentId],
        );
        expect(stored.rows).toHaveLength(1);
        expect(stored.rows[0].code).toMatch(/^[0-9]{4}$/);
      } finally {
        await runtime.query('ROLLBACK');
      }
    });

    it('rapport de diagnostic : une fois, après l’arrivée, visible du restaurateur', async () => {
      expect(
        code(
          await http()
            .post(`/v1/assignments/${assignmentA}/quote`)
            .set(tech.auth)
            .send(quoteBody(true))
            .expect(409),
        ),
      ).toBe('diagnosis_required');
      await diagnose(assignmentA).set(rival.auth).expect(404);
      await http()
        .post(`/v1/assignments/${assignmentA}/diagnosis`)
        .set(tech.auth)
        .send({ cause_identified: true, findings: '   ' })
        .expect(422);
      const created = await diagnose(assignmentA).expect(201);
      expect(created.body).toMatchObject({
        cause_identified: true,
        service_request_id: requestA,
      });
      expect(code(await diagnose(assignmentA).expect(409))).toBe(
        'diagnosis_already_submitted',
      );
      const seen = await http()
        .get(`/v1/service-requests/${requestA}/diagnosis`)
        .set(client.auth)
        .expect(200);
      expect(seen.body).toMatchObject({
        findings: 'Résistance de sole hors service (circuit ouvert).',
      });
    });

    let quoteA: Quote;

    it('devis : lignes, totaux, créneaux ; 15 minutes pour choisir', async () => {
      const past = quoteBody(true);
      past.slots = [{ starts_at: hoursAhead(-1), ends_at: hoursAhead(1) }];
      expect(
        code(
          await http()
            .post(`/v1/assignments/${assignmentA}/quote`)
            .set(tech.auth)
            .send(past)
            .expect(422),
        ),
      ).toBe('invalid_quote_slots');
      const decimals = quoteBody(true);
      decimals.lines[1].quantity = 1.555;
      await http()
        .post(`/v1/assignments/${assignmentA}/quote`)
        .set(tech.auth)
        .send(decimals)
        .expect(422);

      const created = await http()
        .post(`/v1/assignments/${assignmentA}/quote`)
        .set(tech.auth)
        .send(quoteBody(true))
        .expect(201);
      quoteA = created.body as Quote;
      expect(quoteA).toMatchObject({
        status: 'SUBMITTED',
        travel_fee_included: null,
        allowed_actions: [],
        version: {
          number: 1,
          subtotal_cents: 21_550,
          vat_cents: 4310,
          total_cents: 25_860,
        },
      });
      expect(quoteA.version.lines[1]).toMatchObject({
        quantity: 1.5,
        total_cents: 9000,
      });
      expect(quoteA.version.total_with_travel_fee_cents).toBe(
        25_860 + quoteA.version.travel_fee_cents,
      );
      expect(quoteA.version.travel_fee_cents).toBeGreaterThan(0);
      const minutes =
        (new Date(quoteA.decision_deadline).getTime() - Date.now()) / 60_000;
      expect(minutes).toBeGreaterThan(13);
      expect(minutes).toBeLessThanOrEqual(15);
      expect(
        code(
          await http()
            .post(`/v1/assignments/${assignmentA}/quote`)
            .set(tech.auth)
            .send(quoteBody(true))
            .expect(409),
        ),
      ).toBe('quote_already_exists');

      const seen = await clientQuote(requestA);
      expect(seen.allowed_actions).toEqual(['accept', 'schedule', 'refuse']);
      expect(await notifications(client, 'quote.submitted')).toHaveLength(1);
      // Pas de créneau tant que le restaurateur n'a pas choisi de planifier
      expect(
        code(
          await http()
            .post(`/v1/quotes/${quoteA.id}/choose-slot`)
            .set(client.auth)
            .send({ slot_id: quoteA.version.slots[0].id })
            .expect(409),
        ),
      ).toBe('quote_action_not_allowed');
      // Le technicien ne décide pas pour le restaurateur
      await http()
        .post(`/v1/quotes/${quoteA.id}/accept`)
        .set(tech.auth)
        .expect(404);
    });

    it('sans réponse en 15 minutes : à planifier ; sans créneau en 48 h : expiré, demande clôturée pour de bon (R22)', async () => {
      // Les échéances de CE devis sont reculées, puis les délais passent à l'heure réelle : une horloge avancée
      // traiterait aussi les devis des autres fichiers e2e lancés en parallèle (devis expirés à tort).
      const decided = Date.now() - 60_000;
      await backdateQuote(quoteA.id, 'decision_deadline', new Date(decided));
      expect(await quotesService.sweep()).toBeGreaterThanOrEqual(1);
      const toSchedule = await clientQuote(requestA);
      expect(toSchedule).toMatchObject({
        status: 'TO_SCHEDULE',
        travel_fee_included: false,
        allowed_actions: ['choose_slot', 'propose_slot', 'refuse'],
      });
      expect(new Date(toSchedule.scheduling_deadline!).getTime()).toBe(
        decided + 48 * 3_600_000,
      );
      expect(toSchedule.history.at(-1)).toMatchObject({
        from_status: 'SUBMITTED',
        to_status: 'TO_SCHEDULE',
        actor_user_id: null,
      });
      await http()
        .post(`/v1/quotes/${quoteA.id}/accept`)
        .set(client.auth)
        .expect(409);
      expect(await notifications(tech, 'quote.to_schedule')).toHaveLength(1);

      await backdateQuote(
        quoteA.id,
        'scheduling_deadline',
        new Date(Date.now() - 60_000),
      );
      await quotesService.sweep();
      const expired = await clientQuote(requestA);
      // R22 (2026-12-15) : le devis expiré clôt la demande pour de bon, plus de réouverture
      expect(expired).toMatchObject({ status: 'EXPIRED', allowed_actions: [] });
      expect(await notifications(client, 'quote.expired')).toHaveLength(1);
      const detail = (
        await http()
          .get(`/v1/service-requests/${requestA}`)
          .set(client.auth)
          .expect(200)
      ).body as { status: string };
      expect(detail.status).toBe('COMPLETED');
      const statuses = (
        await http()
          .get(`/v1/service-requests/${requestA}/status-history`)
          .set(client.auth)
          .expect(200)
      ).body as { to_status: string; actor_user_id: string | null }[];
      expect(statuses.at(-1)).toMatchObject({
        to_status: 'COMPLETED',
        actor_user_id: null,
      });
      expect(await audited('service_request.closed')).toContain(assignmentA);
      expect(
        code(
          await http()
            .post(`/v1/quotes/${quoteA.id}/reopen`)
            .set(client.auth)
            .expect(409),
        ),
      ).toBe('request_closed');
      // Le technicien n'est plus affecté : plus de nouvelle version
      await http()
        .post(`/v1/assignments/${assignmentA}/quote/revise`)
        .set(tech.auth)
        .send(quoteBody(false))
        .expect((res) => expect([403, 404, 409]).toContain(res.status));
      // Passage suivant : rien à refaire (clôture idempotente)
      await quotesService.sweep();
      expect(
        (await audited('service_request.closed')).filter(
          (id) => id === assignmentA,
        ),
      ).toHaveLength(1);
    });

    it('intervention immédiate : déplacement compris ; à planifier puis refus', async () => {
      const immediate = await assignedRequest('Four mixte');
      await arrive(immediate.assignmentId);
      await diagnose(immediate.assignmentId).expect(201);
      const created = (
        await http()
          .post(`/v1/assignments/${immediate.assignmentId}/quote`)
          .set(tech.auth)
          .send(quoteBody(true))
          .expect(201)
      ).body as Quote;
      const accepted = (
        await http()
          .post(`/v1/quotes/${created.id}/accept`)
          .set(client.auth)
          .expect(200)
      ).body as Quote;
      expect(accepted).toMatchObject({
        status: 'ACCEPTED',
        travel_fee_included: true,
        allowed_actions: [],
      });
      await http()
        .post(`/v1/quotes/${created.id}/refuse`)
        .set(client.auth)
        .send({})
        .expect(409);
      expect(await audited('quote.accepted')).toContain(created.id);
      expect(await notifications(tech, 'quote.accepted')).toHaveLength(1);

      const later = await assignedRequest('Salamandre');
      await arrive(later.assignmentId);
      await diagnose(later.assignmentId).expect(201);
      const noStock = (
        await http()
          .post(`/v1/assignments/${later.assignmentId}/quote`)
          .set(tech.auth)
          .send(quoteBody(false))
          .expect(201)
      ).body as Quote;
      expect((await clientQuote(later.requestId)).allowed_actions).toEqual([
        'schedule',
        'refuse',
      ]);
      expect(
        code(
          await http()
            .post(`/v1/quotes/${noStock.id}/accept`)
            .set(client.auth)
            .expect(409),
        ),
      ).toBe('quote_action_not_allowed');
      const scheduled = (
        await http()
          .post(`/v1/quotes/${noStock.id}/schedule`)
          .set(client.auth)
          .expect(200)
      ).body as Quote;
      expect(scheduled).toMatchObject({
        status: 'TO_SCHEDULE',
        travel_fee_included: false,
      });
      const refused = (
        await http()
          .post(`/v1/quotes/${noStock.id}/refuse`)
          .set(client.auth)
          .send({ reason: 'Trop cher' })
          .expect(200)
      ).body as Quote;
      expect(refused).toMatchObject({
        status: 'REFUSED',
        travel_fee_included: false,
      });
      expect(refused.history.at(-1)).toMatchObject({ to_status: 'REFUSED' });
      expect(await audited('quote.refused')).toContain(noStock.id);
    });

    it('tout de suite sans créneau : à planifier, puis le technicien propose ses créneaux', async () => {
      const visit = await assignedRequest('Friteuse');
      await arrive(visit.assignmentId);
      await diagnose(visit.assignmentId).expect(201);
      // Sans créneau : refusé si la réparation n'est pas possible tout de suite
      expect(
        code(
          await http()
            .post(`/v1/assignments/${visit.assignmentId}/quote`)
            .set(tech.auth)
            .send({ ...quoteBody(false), slots: [] })
            .expect(422),
        ),
      ).toBe('invalid_quote_slots');
      const created = (
        await http()
          .post(`/v1/assignments/${visit.assignmentId}/quote`)
          .set(tech.auth)
          .send({ ...quoteBody(true), slots: [] })
          .expect(201)
      ).body as Quote;
      expect(created.version.slots).toEqual([]);
      expect(created.allowed_actions).toEqual([]);
      // Trop tôt pour proposer des créneaux : le restaurateur n'a pas choisi de planifier
      expect(
        code(
          await http()
            .post(`/v1/assignments/${visit.assignmentId}/quote/slots`)
            .set(tech.auth)
            .send({
              slots: [{ starts_at: hoursAhead(24), ends_at: hoursAhead(26) }],
            })
            .expect(409),
        ),
      ).toBe('quote_action_not_allowed');

      const scheduled = (
        await http()
          .post(`/v1/quotes/${created.id}/schedule`)
          .set(client.auth)
          .expect(200)
      ).body as Quote;
      expect(scheduled).toMatchObject({
        status: 'TO_SCHEDULE',
        allowed_actions: ['propose_slot', 'refuse'],
      });
      const toTech = await notifications(tech, 'quote.to_schedule');
      expect(
        toTech.some((n) => n.body.includes('proposez-lui vos créneaux')),
      ).toBe(true);

      await http()
        .post(`/v1/assignments/${visit.assignmentId}/quote/slots`)
        .set(tech.auth)
        .send({ slots: [] })
        .expect(422);
      const proposed = (
        await http()
          .post(`/v1/assignments/${visit.assignmentId}/quote/slots`)
          .set(tech.auth)
          .send({
            slots: [
              { starts_at: hoursAhead(24), ends_at: hoursAhead(26) },
              { starts_at: hoursAhead(30), ends_at: hoursAhead(32) },
            ],
          })
          .expect(200)
      ).body as Quote;
      expect(proposed).toMatchObject({
        status: 'TO_SCHEDULE',
        allowed_actions: [],
      });
      expect(proposed.version.slots).toHaveLength(2);
      expect(proposed.version.number).toBe(created.version.number);
      expect(proposed.version.total_cents).toBe(created.version.total_cents);
      // Une seule fois : les créneaux sont posés
      await http()
        .post(`/v1/assignments/${visit.assignmentId}/quote/slots`)
        .set(tech.auth)
        .send({
          slots: [{ starts_at: hoursAhead(40), ends_at: hoursAhead(42) }],
        })
        .expect(409);

      const forClient = await clientQuote(visit.requestId);
      expect(forClient.allowed_actions).toEqual([
        'choose_slot',
        'propose_slot',
        'refuse',
      ]);
      const chosen = (
        await http()
          .post(`/v1/quotes/${created.id}/choose-slot`)
          .set(client.auth)
          .send({ slot_id: forClient.version.slots[0].id })
          .expect(200)
      ).body as Quote;
      expect(chosen.status).toBe('SCHEDULED');
    });

    it('créneau proposé par le restaurateur : le technicien en propose d’autres, puis accepte le sien', async () => {
      const visit = await assignedRequest('Sauteuse');
      await arrive(visit.assignmentId);
      await diagnose(visit.assignmentId).expect(201);
      const created = (
        await http()
          .post(`/v1/assignments/${visit.assignmentId}/quote`)
          .set(tech.auth)
          .send({ ...quoteBody(true), slots: [] })
          .expect(201)
      ).body as Quote;
      const slot = (from: number) => ({
        starts_at: hoursAhead(from),
        ends_at: hoursAhead(from + 2),
      });
      const propose = (body: object) =>
        http()
          .post(`/v1/quotes/${created.id}/propose-slot`)
          .set(client.auth)
          .send(body);
      const accept = (body: object) =>
        http()
          .post(`/v1/assignments/${visit.assignmentId}/quote/accept-slot`)
          .set(tech.auth)
          .send(body);

      // Trop tôt : le restaurateur n'a pas encore choisi de planifier
      await propose(slot(24)).expect(409);
      await http()
        .post(`/v1/quotes/${created.id}/schedule`)
        .set(client.auth)
        .expect(200);
      expect(code(await propose(slot(-3)).expect(422))).toBe(
        'invalid_quote_slots',
      );
      // Rien à accepter tant que rien n'est proposé
      await accept(slot(24)).expect(409);

      const first = slot(24);
      const asked = (await propose(first).expect(200)).body as Quote;
      expect(asked.status).toBe('TO_SCHEDULE');
      expect(Date.parse(asked.customer_slot!.starts_at)).toBe(
        Date.parse(first.starts_at),
      );
      expect(await notifications(tech, 'quote.slot_requested')).toHaveLength(1);

      // Il change d'avis : l'ancien créneau ne peut plus être accepté
      const second = slot(48);
      await propose(second).expect(200);
      expect(code(await accept(first).expect(409))).toBe('quote_slot_changed');

      // Le restaurateur ne répond pas à la place du technicien, un tiers ne voit rien
      await http()
        .post(`/v1/assignments/${visit.assignmentId}/quote/accept-slot`)
        .set(client.auth)
        .send(second)
        .expect(404);
      await http()
        .post(`/v1/quotes/${created.id}/propose-slot`)
        .set(tech.auth)
        .send(second)
        .expect(404);

      // Le technicien répond par ses créneaux : la proposition du restaurateur n'attend plus
      const countered = (
        await http()
          .post(`/v1/assignments/${visit.assignmentId}/quote/slots`)
          .set(tech.auth)
          .send({ slots: [slot(30)] })
          .expect(200)
      ).body as Quote;
      expect(countered).toMatchObject({
        customer_slot: null,
        allowed_actions: [],
      });

      // Aucun ne convient : nouvelle proposition, acceptée cette fois
      const third = slot(72);
      const back = (await propose(third).expect(200)).body as Quote;
      expect(back.allowed_actions).toEqual([
        'choose_slot',
        'propose_slot',
        'refuse',
      ]);
      const accepted = (await accept(third).expect(200)).body as Quote;
      expect(accepted).toMatchObject({
        status: 'SCHEDULED',
        customer_slot: null,
        allowed_actions: [],
      });
      expect(Date.parse(accepted.chosen_slot!.starts_at)).toBe(
        Date.parse(third.starts_at),
      );
      expect(await notifications(client, 'quote.slot_accepted')).toHaveLength(
        1,
      );
      expect(await audited('quote.slot_chosen')).toContain(created.id);
    });

    it('accueil du restaurateur : interventions en cours, étape par étape, jamais celles d’une autre organisation', async () => {
      const ongoing = async (requestId: string) =>
        (
          (
            await http()
              .get(`/v1/organizations/${clientOrgId}/ongoing-interventions`)
              .set(client.auth)
              .expect(200)
          ).body as {
            items: {
              service_request_id: string;
              step: string;
              action_required: boolean;
              expected_arrival_at: string | null;
              deadline: string | null;
              technician: Record<string, string>;
            }[];
          }
        ).items.find((item) => item.service_request_id === requestId);

      const { requestId, assignmentId } = await assignedRequest('Plancha');
      const found = await ongoing(requestId);
      expect(found).toMatchObject({
        step: 'TECHNICIAN_FOUND',
        action_required: false,
        equipment_name: 'Plancha',
      });
      // Du technicien, seulement son nom
      expect(Object.keys(found!.technician).sort()).toEqual([
        'first_name',
        'last_name',
      ]);

      await http()
        .post(`/v1/assignments/${assignmentId}/start-travel`)
        .set(tech.auth)
        .send({})
        .expect(200);
      expect((await ongoing(requestId))?.step).toBe('ON_THE_WAY');
      await arrive(assignmentId);
      expect((await ongoing(requestId))?.step).toBe('ON_SITE');
      await diagnose(assignmentId).expect(201);
      expect((await ongoing(requestId))?.step).toBe('DIAGNOSED');
      const quote = (
        await http()
          .post(`/v1/assignments/${assignmentId}/quote`)
          .set(tech.auth)
          .send(quoteBody(true))
          .expect(201)
      ).body as Quote;
      const toDecide = await ongoing(requestId);
      expect(toDecide).toMatchObject({
        step: 'QUOTE_TO_DECIDE',
        action_required: true,
      });
      expect(toDecide?.deadline).not.toBeNull();
      await http()
        .post(`/v1/quotes/${quote.id}/refuse`)
        .set(client.auth)
        .send({})
        .expect(200);
      expect(await ongoing(requestId)).toBeUndefined();

      // Ni le technicien, ni un tiers, ne lisent cette liste
      for (const outsider of [tech, rival])
        await http()
          .get(`/v1/organizations/${clientOrgId}/ongoing-interventions`)
          .set(outsider.auth)
          .expect(404);
    });

    it('cloisonnement en base : ni un tiers ni un autre technicien ne lisent rapports, devis et positions', async () => {
      for (const outsider of [rival.id, randomUUID()]) {
        await runtime.query('BEGIN');
        try {
          await runtime.query("SELECT set_config('app.user_id', $1, true)", [
            outsider,
          ]);
          for (const table of [
            'diagnostic_reports',
            'quotes',
            'quote_versions',
            'quote_lines',
            'quote_slots',
            'quote_status_history',
            'assignment_positions',
          ]) {
            // Aucune ligne visible : le concurrent n'a ni affectation ni devis, l'inconnu n'est membre de rien
            const rows = await runtime.query<{ count: string }>(
              `SELECT count(*) FROM app.${table}`,
            );
            expect(rows.rows[0].count).toBe('0');
          }
        } finally {
          await runtime.query('ROLLBACK');
        }
      }
    });

    it('délais des devis : lecture et modification par l’administration, versionnées', async () => {
      const current = (
        await http().get('/v1/admin/quote-settings').set(admin.auth).expect(200)
      ).body as {
        version: number;
        decision_minutes: number;
        scheduling_hours: number;
      };
      await http().get('/v1/admin/quote-settings').set(client.auth).expect(403);
      const values = {
        decision_minutes: current.decision_minutes,
        scheduling_hours: current.scheduling_hours,
      };
      await http()
        .put('/v1/admin/quote-settings')
        .set(admin.auth)
        .send({ ...values, decision_minutes: 0 })
        .expect(422);
      const saved = (
        await http()
          .put('/v1/admin/quote-settings')
          .set(admin.auth)
          .send(values)
          .expect(200)
      ).body as { id: string; version: number };
      expect(saved.version).toBeGreaterThan(current.version);
      expect(await audited('quote_settings.updated')).toContain(saved.id);
    });

    /** Colonnes R24 d'UNE affectation reculées (connexion du propriétaire) : jamais l'horloge du serveur. */
    async function backdateAssignment(
      assignmentId: string,
      column: 'expected_arrival_at' | 'late_check_at',
      at: Date,
    ) {
      const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      const owner = new pg.Client({ connectionString: url.toString() });
      await owner.connect();
      try {
        // Nom de colonne choisi parmi deux valeurs fixes ; valeurs paramétrées
        await owner.query(
          column === 'expected_arrival_at'
            ? 'UPDATE app.assignments SET expected_arrival_at = $1 WHERE id = $2'
            : 'UPDATE app.assignments SET late_check_at = $1 WHERE id = $2',
          [at, assignmentId],
        );
      } finally {
        await owner.end();
      }
    }

    type Lateness = {
      expected_arrival_at: string | null;
      late_since: string | null;
      reply_before: string | null;
    };
    const techAssignment = async (assignmentId: string) =>
      (
        await http()
          .get(`/v1/assignments/${assignmentId}`)
          .set(tech.auth)
          .expect(200)
      ).body as Assignment & { lateness: Lateness };
    const clientRequest = async (requestId: string) =>
      (
        await http()
          .get(`/v1/service-requests/${requestId}`)
          .set(client.auth)
          .expect(200)
      ).body as {
        status: string;
        allowed_actions: string[];
        assignment: {
          id: string;
          expected_arrival_at: string | null;
          late_since: string | null;
        } | null;
        dispatch: { zone: string } | null;
      };
    const offersFor = async (account: Account, requestId: string) =>
      (
        (
          await http()
            .get('/v1/me/offers')
            .query({ limit: 100 })
            .set(account.auth)
            .expect(200)
        ).body as {
          items: { service_request_id: string; status: string }[];
        }
      ).items.filter(
        (o) => o.service_request_id === requestId && o.status === 'PENDING',
      );

    it('R24 : en retard, « toujours en route ? », puis désistement constaté et relance sur toutes les zones', async () => {
      const { requestId, assignmentId } = await assignedRequest(
        'Lave-vaisselle retard',
      );
      // Départ à environ 20 km (position partagée) : 20 × 1,3 km à 40 km/h = 39 min, + marge 20 min
      const departed = (
        await http()
          .post(`/v1/assignments/${assignmentId}/start-travel`)
          .set(tech.auth)
          .send({ position: { latitude: 49.0283, longitude: 2.4393 } })
          .expect(200)
      ).body as Assignment & { lateness: Lateness };
      const eta = new Date(departed.lateness.expected_arrival_at!).getTime();
      expect(eta).toBeGreaterThan(Date.now() + 50 * 60_000);
      expect(eta).toBeLessThan(Date.now() + 70 * 60_000);
      expect(departed.lateness.late_since).toBeNull();
      let seen = await clientRequest(requestId);
      expect(seen.assignment?.expected_arrival_at).toBe(
        departed.lateness.expected_arrival_at,
      );
      // Pas encore en retard : pas d'annulation (barème à préciser)
      expect(seen.allowed_actions).not.toContain('cancel');
      expect(
        code(
          await http()
            .post(`/v1/service-requests/${requestId}/cancel`)
            .set(client.auth)
            .send({})
            .expect(409),
        ),
      ).toBe('request_not_cancellable');
      await http()
        .post(`/v1/assignments/${assignmentId}/confirm-on-the-way`)
        .set(tech.auth)
        .send({})
        .expect(409);

      // Heure prévue dépassée, aucune position : on demande au technicien
      await backdateAssignment(
        assignmentId,
        'expected_arrival_at',
        new Date(Date.now() - 60_000),
      );
      await assignmentsService.watchArrivals();
      let mission = await techAssignment(assignmentId);
      expect(mission.lateness.late_since).not.toBeNull();
      expect(mission.lateness.reply_before).not.toBeNull();
      expect(mission.allowed_actions).toContain('confirm_on_the_way');
      expect(await notifications(tech, 'assignment.late_check')).toHaveLength(
        1,
      );
      seen = await clientRequest(requestId);
      expect(seen.allowed_actions).toContain('cancel');
      expect(seen.assignment?.late_since).not.toBeNull();
      // Passage suivant dans le délai de réponse : rien de plus
      await assignmentsService.watchArrivals();
      expect(await notifications(tech, 'assignment.late_check')).toHaveLength(
        1,
      );

      // Le technicien répond : nouvelle arrivée prévue, l'annulation sans frais reste possible
      const confirmed = (
        await http()
          .post(`/v1/assignments/${assignmentId}/confirm-on-the-way`)
          .set(tech.auth)
          .send({ position: away })
          .expect(200)
      ).body as Assignment & { lateness: Lateness };
      expect(confirmed.lateness.reply_before).toBeNull();
      expect(
        new Date(confirmed.lateness.expected_arrival_at!).getTime(),
      ).toBeGreaterThan(Date.now());
      expect((await clientRequest(requestId)).allowed_actions).toContain(
        'cancel',
      );

      // De nouveau en retard, puis sans réponse ni progression dans le délai : désistement constaté
      await backdateAssignment(
        assignmentId,
        'expected_arrival_at',
        new Date(Date.now() - 60_000),
      );
      await assignmentsService.watchArrivals();
      await backdateAssignment(
        assignmentId,
        'late_check_at',
        new Date(Date.now() - 11 * 60_000),
      );
      await assignmentsService.watchArrivals();
      seen = await clientRequest(requestId);
      expect(seen.status).toBe('SUBMITTED');
      expect(seen.assignment).toBeNull();
      // Toutes les zones tout de suite, aux mêmes frais, sans le technicien absent
      expect(seen.dispatch?.zone).toBe('C');
      expect(
        await notifications(client, 'service_request.technician_withdrawn'),
      ).toHaveLength(1);
      expect(await notifications(tech, 'assignment.no_show')).toHaveLength(1);
      expect(await offersFor(tech, requestId)).toHaveLength(0);
      expect(await offersFor(rival, requestId)).toHaveLength(1);
      await http()
        .get(`/v1/assignments/${assignmentId}`)
        .set(tech.auth)
        .expect((res) => expect([404, 409]).toContain(res.status));
      expect(await audited('assignment.ended')).toContain(assignmentId);
      // Passage suivant : rien à refaire
      await assignmentsService.watchArrivals();
      expect(
        (await audited('assignment.ended')).filter((id) => id === assignmentId),
      ).toHaveLength(1);
      await http()
        .post(`/v1/service-requests/${requestId}/cancel`)
        .set(client.auth)
        .send({})
        .expect(200);
    });

    it('R24 : le technicien se désiste ; le restaurateur annule sans frais un technicien en retard', async () => {
      const first = await assignedRequest('Friteuse désistement');
      await http()
        .post(`/v1/assignments/${first.assignmentId}/withdraw`)
        .set(rival.auth)
        .expect(404);
      await http()
        .post(`/v1/assignments/${first.assignmentId}/withdraw`)
        .set(tech.auth)
        .expect(204);
      const relaunched = await clientRequest(first.requestId);
      expect(relaunched.status).toBe('SUBMITTED');
      expect(relaunched.dispatch?.zone).toBe('C');
      expect(await offersFor(tech, first.requestId)).toHaveLength(0);
      await http()
        .post(`/v1/service-requests/${first.requestId}/cancel`)
        .set(client.auth)
        .send({})
        .expect(200);

      const second = await assignedRequest('Salamandre retard');
      await http()
        .post(`/v1/assignments/${second.assignmentId}/start-travel`)
        .set(tech.auth)
        .send({})
        .expect(200);
      await backdateAssignment(
        second.assignmentId,
        'expected_arrival_at',
        new Date(Date.now() - 60_000),
      );
      expect((await clientRequest(second.requestId)).allowed_actions).toEqual([
        'cancel',
      ]);
      const cancelled = (
        await http()
          .post(`/v1/service-requests/${second.requestId}/cancel`)
          .set(client.auth)
          .send({ reason: 'Le technicien n’arrive pas' })
          .expect(200)
      ).body as { status: string };
      expect(cancelled.status).toBe('CANCELLED');
      expect(await notifications(tech, 'assignment.cancelled')).toHaveLength(1);
      const mine = (
        await http().get('/v1/me/assignments').set(tech.auth).expect(200)
      ).body as { items: { id: string }[] };
      expect(mine.items.map((a) => a.id)).not.toContain(second.assignmentId);
      // Une fois l'arrivée acquise, plus de désistement
      const third = await assignedRequest('Grill arrivé');
      await arrive(third.assignmentId);
      expect(
        code(
          await http()
            .post(`/v1/assignments/${third.assignmentId}/withdraw`)
            .set(tech.auth)
            .expect(409),
        ),
      ).toBe('already_arrived');
    });
  },
);
