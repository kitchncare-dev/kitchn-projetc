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
import { MediaRetentionService } from '../src/modules/files/media-retention.service.js';
import { InterventionsService } from '../src/modules/interventions/interventions.service.js';
import { QuotesService } from '../src/modules/quotes/quotes.service.js';
import { enrollMfa } from './mfa-helper.js';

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
  travel_fee_included: boolean | null;
  history: {
    from_status: string | null;
    to_status: string;
    actor_user_id: string | null;
  }[];
  allowed_actions: string[];
};

const PDF = Buffer.from('%PDF-1.7\n% justificatif\n');
const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('photo de la panne'),
]);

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
 * Intervention et clôture (F16) : démarrage sur devis accepté (immédiat, sans code) ou planifié (code à 6
 * chiffres du restaurateur, erreurs comptées, blocage, nouveau code), compte rendu, photos, fin sans validation,
 * entrée vérifiée de l'historique, équipement libéré ; clôture avec le seul rapport ; cloisonnement.
 * Ignoré sans base. Même décor que on-site.e2e-spec.ts (Vincennes, techniciens à Saint-Mandé).
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Intervention, compte rendu et clôture (e2e)',
  () => {
    let app: INestApplication<App>;
    let assignmentsService: AssignmentsService;
    let quotesService: QuotesService;
    let runtime: pg.Client;
    let legalIds: string[];
    let admin: Account;
    let client: Account;
    let tech: Technician;
    let rival: Technician;
    let establishmentId: string;
    let clientOrgId: string;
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

    const arrive = async (assignmentId: string, start = Date.now()) => {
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
          items: { type: string; data: Record<string, unknown> | null }[];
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
      admin = await register('f16.admin');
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
              name: `Four intervention ${randomUUID().slice(0, 8)}`,
            })
            .expect(201)
        ).body as { id: string }
      ).id;

      client = await register('f16.client');
      const organization = await http()
        .post('/v1/organizations')
        .set(client.auth)
        .send({ type: 'CUSTOMER', legal_name: 'Brasserie de Vincennes' })
        .expect(201);
      clientOrgId = (organization.body as { id: string }).id;
      const establishment = await http()
        .post(`/v1/organizations/${clientOrgId}/establishments`)
        .set(client.auth)
        .send({
          name: 'Bistrot du Château',
          kind: 'RESTAURANT',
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
      tech = await technician('f16.tech');
      rival = await technician('f16.rival');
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

    type Intervention = {
      id: string;
      status: string;
      scheduled: boolean;
      quote_version: number;
      work_done: string | null;
      back_in_service: boolean | null;
      replaced_parts: {
        label: string;
        reference: string | null;
        quantity: number;
      }[];
      photos: { id: string; kind: string }[];
      allowed_actions: string[];
    };
    type Quoted = Quote & {
      start_code: { code: string; locked: boolean } | null;
    };

    /** Demande affectée, arrivée validée, rapport et devis envoyés. */
    async function quoted(name: string, arrivedFrom?: number) {
      const ids = await assignedRequest(name);
      await arrive(ids.assignmentId, arrivedFrom);
      await diagnose(ids.assignmentId).expect(201);
      const quote = (
        await http()
          .post(`/v1/assignments/${ids.assignmentId}/quote`)
          .set(tech.auth)
          .send(quoteBody(true))
          .expect(201)
      ).body as Quote;
      return { ...ids, quote };
    }

    const report = {
      work_done: 'Résistance de sole remplacée, essai de chauffe correct.',
      back_in_service: true,
      remark: 'Prévoir un détartrage dans six mois',
      replaced_parts: [
        { label: 'Résistance de sole 3 kW', reference: 'RS-3000', quantity: 1 },
      ],
    };

    let immediate: {
      requestId: string;
      assignmentId: string;
      equipmentId: string;
    };
    let interventionId: string;

    it('intervention immédiate : démarrage sans code, pièces du devis préremplies', async () => {
      const ids = await quoted('Four immédiat');
      immediate = ids;
      // Pas de démarrage avant la décision du restaurateur
      expect(
        code(
          await http()
            .post(`/v1/assignments/${ids.assignmentId}/intervention`)
            .set(tech.auth)
            .send({})
            .expect(409),
        ),
      ).toBe('quote_not_accepted');
      await http()
        .post(`/v1/quotes/${ids.quote.id}/accept`)
        .set(client.auth)
        .expect(200);
      // Un autre technicien ne démarre pas
      await http()
        .post(`/v1/assignments/${ids.assignmentId}/intervention`)
        .set(rival.auth)
        .send({})
        .expect(404);
      const started = (
        await http()
          .post(`/v1/assignments/${ids.assignmentId}/intervention`)
          .set(tech.auth)
          .send({})
          .expect(201)
      ).body as Intervention;
      interventionId = started.id;
      // Prix final : connu à la clôture seulement
      expect(
        code(
          await http()
            .get(`/v1/service-requests/${ids.requestId}/final-price`)
            .set(client.auth)
            .expect(409),
        ),
      ).toBe('request_not_completed');
      expect(started).toMatchObject({
        status: 'STARTED',
        scheduled: false,
        quote_version: 1,
        work_done: null,
        replaced_parts: [
          { label: 'Résistance de sole 3 kW', reference: null, quantity: 1 },
        ],
        allowed_actions: ['save_report', 'add_photo'],
      });
      expect(
        code(
          await http()
            .post(`/v1/assignments/${ids.assignmentId}/intervention`)
            .set(tech.auth)
            .send({})
            .expect(409),
        ),
      ).toBe('intervention_already_started');
      expect(await notifications(client, 'intervention.started')).toHaveLength(
        1,
      );
    });

    it('compte rendu, photos ; fin refusée tant qu’il est incomplet', async () => {
      const path = `/v1/assignments/${immediate.assignmentId}/intervention`;
      expect(
        code(await http().post(`${path}/complete`).set(tech.auth).expect(409)),
      ).toBe('report_incomplete');
      // Un PDF n'est pas une photo
      expect(
        code(
          await http()
            .post(`${path}/photos`)
            .set(tech.auth)
            .field('kind', 'BEFORE')
            .attach('file', PDF, { filename: 'devis.pdf' })
            .expect(422),
        ),
      ).toBe('unsupported_file_type');
      const withPhoto = (
        await http()
          .post(`${path}/photos`)
          .set(tech.auth)
          .field('kind', 'BEFORE')
          .attach('file', PNG, { filename: 'avant.png' })
          .expect(201)
      ).body as Intervention;
      expect(withPhoto.photos).toMatchObject([{ kind: 'BEFORE' }]);
      const second = (
        await http()
          .post(`${path}/photos`)
          .set(tech.auth)
          .field('kind', 'AFTER')
          .attach('file', PNG, { filename: 'apres.png' })
          .expect(201)
      ).body as Intervention;
      const removed = (
        await http()
          .post(`${path}/photos/${second.photos[1].id}/remove`)
          .set(tech.auth)
          .expect(200)
      ).body as Intervention;
      expect(removed.photos).toHaveLength(1);
      await http()
        .put(`${path}/report`)
        .set(tech.auth)
        .send({ ...report, back_in_service: 'oui' })
        .expect(422);
      const saved = (
        await http()
          .put(`${path}/report`)
          .set(tech.auth)
          .send(report)
          .expect(200)
      ).body as Intervention;
      expect(saved).toMatchObject({
        work_done: report.work_done,
        back_in_service: true,
        replaced_parts: report.replaced_parts,
        allowed_actions: [
          'save_report',
          'add_photo',
          'remove_photo',
          'complete',
        ],
      });
      // Le restaurateur lit le compte rendu en cours et les photos ; pas d'action
      const seen = (
        await http()
          .get(`/v1/service-requests/${immediate.requestId}/intervention`)
          .set(client.auth)
          .expect(200)
      ).body as Intervention;
      expect(seen.allowed_actions).toEqual([]);
      const link = await http()
        .get(
          `/v1/service-requests/${immediate.requestId}/intervention/photos/${seen.photos[0].id}/download`,
        )
        .set(client.auth)
        .expect(200);
      expect((link.body as { url: string }).url).toBeTruthy();
    });

    it('cloisonnement : une autre organisation ne voit ni l’intervention ni ses photos', async () => {
      const intruder = await register('f16.intruder');
      await http()
        .get(`/v1/service-requests/${immediate.requestId}/intervention`)
        .set(intruder.auth)
        .expect(404);
      await http()
        .get(`/v1/assignments/${immediate.assignmentId}/intervention`)
        .set(rival.auth)
        .expect(404);
      await http()
        .put(`/v1/assignments/${immediate.assignmentId}/intervention/report`)
        .set(rival.auth)
        .send(report)
        .expect(404);
      // En base : ni un tiers ni un autre technicien ne lisent interventions, photos et codes de démarrage
      for (const outsider of [intruder.id, rival.id]) {
        await runtime.query('BEGIN');
        try {
          await runtime.query("SELECT set_config('app.user_id', $1, true)", [
            outsider,
          ]);
          for (const table of [
            'interventions',
            'intervention_photos',
            'quote_start_codes',
            'assignment_start_codes',
          ]) {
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

    it('fin : demande clôturée sans validation, entrée vérifiée, équipement libéré', async () => {
      const path = `/v1/assignments/${immediate.assignmentId}/intervention`;
      const done = (
        await http().post(`${path}/complete`).set(tech.auth).expect(200)
      ).body as Intervention;
      expect(done).toMatchObject({ status: 'COMPLETED', allowed_actions: [] });
      // Compte rendu figé
      expect(
        code(
          await http()
            .put(`${path}/report`)
            .set(tech.auth)
            .send(report)
            .expect(409),
        ),
      ).toBe('intervention_completed');
      const detail = (
        await http()
          .get(`/v1/service-requests/${immediate.requestId}`)
          .set(client.auth)
          .expect(200)
      ).body as {
        status: string;
        allowed_actions: string[];
        assignment: { id: string } | null;
      };
      expect(detail.status).toBe('COMPLETED');
      expect(detail.allowed_actions).toEqual([]);
      // Le restaurateur garde le technicien, le rapport et le devis après la clôture
      expect(detail.assignment?.id).toBe(immediate.assignmentId);
      const history = (
        await http()
          .get(`/v1/equipment/${immediate.equipmentId}/history`)
          .set(client.auth)
          .expect(200)
      ).body as {
        items: {
          source: string;
          kind: string;
          intervention_id: string | null;
          replaced_parts: string | null;
          allowed_actions: string[];
        }[];
      };
      expect(history.items).toContainEqual(
        expect.objectContaining({
          source: 'VERIFIED',
          kind: 'PART_REPLACEMENT',
          intervention_id: interventionId,
          replaced_parts: '1 x Résistance de sole 3 kW (RS-3000)',
          allowed_actions: [],
        }),
      );
      expect(
        await notifications(client, 'intervention.completed'),
      ).toHaveLength(1);
      expect(await audited('intervention.completed')).toContain(interventionId);
      // L'affectation est terminée : elle quitte la liste du technicien, qui garde la lecture de l'intervention
      const mine = (
        await http().get('/v1/me/assignments').set(tech.auth).expect(200)
      ).body as { items: { id: string }[] };
      expect(mine.items.map((a) => a.id)).not.toContain(immediate.assignmentId);
      await http().get(path).set(tech.auth).expect(200);

      // Historique du technicien : la mission terminée, résumée, sans contact ni consignes d'accès
      type HistoryItem = {
        id: string;
        service_request_id: string;
        outcome: string;
        equipment_name: string;
        place: Record<string, string | null>;
      };
      const past = (
        await http().get('/v1/me/interventions').set(tech.auth).expect(200)
      ).body as { items: HistoryItem[]; total: number };
      const item = past.items.find((i) => i.id === immediate.assignmentId);
      expect(item).toMatchObject({
        service_request_id: immediate.requestId,
        outcome: 'INTERVENTION',
      });
      expect(Object.keys(item!.place).sort()).toEqual([
        'address_line1',
        'address_line2',
        'city',
        'kind',
        'name',
        'postal_code',
      ]);
      await http()
        .get(`/v1/me/interventions/${immediate.assignmentId}`)
        .set(tech.auth)
        .expect(200);
      await http()
        .get(`/v1/me/interventions/${immediate.assignmentId}`)
        .set(rival.auth)
        .expect(404);
      // Le devis réalisé reste lisible par le technicien (document à télécharger)
      const quote = (
        await http()
          .get(`/v1/assignments/${immediate.assignmentId}/quote`)
          .set(tech.auth)
          .expect(200)
      ).body as {
        status: string;
        version: {
          total_cents: number;
          travel_fee_cents: number;
          total_with_travel_fee_cents: number;
        };
      };
      expect(quote.status).toBe('ACCEPTED');
      // La proposition acceptée mène à la fiche de mission
      const accepted = (
        await http()
          .get('/v1/me/offers')
          .query({ status: 'ACCEPTED', limit: 100 })
          .set(tech.auth)
          .expect(200)
      ).body as {
        items: { service_request_id: string; assignment_id: string | null }[];
      };
      expect(
        accepted.items.find((o) => o.service_request_id === immediate.requestId)
          ?.assignment_id,
      ).toBe(immediate.assignmentId);
      // Prix final côté restaurateur : devis réalisé + déplacement
      const price = (
        await http()
          .get(`/v1/service-requests/${immediate.requestId}/final-price`)
          .set(client.auth)
          .expect(200)
      ).body as Record<string, number | null>;
      expect(price).toMatchObject({
        quote_total_cents: quote.version.total_cents,
        travel_fee_cents: quote.version.travel_fee_cents,
        total_cents: quote.version.total_with_travel_fee_cents,
      });
      await http()
        .get(`/v1/service-requests/${immediate.requestId}/final-price`)
        .set(rival.auth)
        .expect((res) => expect([403, 404]).toContain(res.status));
      // Le même équipement peut recevoir une nouvelle demande
      await http()
        .post(`/v1/establishments/${establishmentId}/service-requests`)
        .set(client.auth)
        .send({
          equipment_id: immediate.equipmentId,
          urgency: 'NORMAL',
          description: 'Nouveau contrôle',
        })
        .expect(201);
    });

    it('finances : déplacement dû et devis accepté, côté restaurateur et côté technicien', async () => {
      type Op = {
        kind: string;
        status: string;
        assignment_id: string;
        amount_cents: number;
        subtotal_cents: number | null;
        vat_cents: number | null;
        net_cents: number | null;
        establishment_id: string | null;
        equipment_id: string | null;
      };
      type Summary = {
        month: string;
        total_cents: number;
        travel_cents: number;
        repair_cents: number;
        repair_subtotal_cents: number;
        repair_vat_cents: number;
        net_total_cents: number | null;
        net_travel_cents: number | null;
        previous_total_cents: number;
        breakdown: Record<string, number>;
        operations_count: number;
        by_establishment: Groups | null;
        by_equipment: Groups | null;
      };
      type Groups = {
        items: { id: string; total_cents: number }[];
        others: { count: number; total_cents: number } | null;
      };
      type Page = { items: Op[]; total: number };
      const quote = (
        await http()
          .get(`/v1/assignments/${immediate.assignmentId}/quote`)
          .set(tech.auth)
          .expect(200)
      ).body as Quote;
      const mine = (ops: Op[]) =>
        ops.filter((o) => o.assignment_id === immediate.assignmentId);
      const sum = (ops: Op[], key: 'amount_cents' | 'net_cents') =>
        ops.reduce((t, o) => t + (o[key] ?? 0), 0);

      const customer = (
        await http()
          .get(`/v1/organizations/${clientOrgId}/finances`)
          .set(client.auth)
          .expect(200)
      ).body as Summary;
      const customerPage = (
        await http()
          .get(`/v1/organizations/${clientOrgId}/finances/operations`)
          .query({ limit: 100 })
          .set(client.auth)
          .expect(200)
      ).body as Page;
      expect(customerPage.total).toBe(customer.operations_count);
      expect(customerPage.items).toHaveLength(customer.operations_count);
      const ops = mine(customerPage.items);
      expect(ops.map((o) => o.kind).sort()).toEqual(['REPAIR', 'TRAVEL']);
      const repair = ops.find((o) => o.kind === 'REPAIR')!;
      const travel = ops.find((o) => o.kind === 'TRAVEL')!;
      expect(repair).toMatchObject({
        status: 'TO_COLLECT',
        amount_cents: quote.version.total_cents,
        subtotal_cents: quote.version.subtotal_cents,
        vat_cents: quote.version.vat_cents,
        net_cents: null,
        establishment_id: establishmentId,
        equipment_id: immediate.equipmentId,
      });
      expect(travel.amount_cents).toBe(quote.version.travel_fee_cents);
      // Totaux et regroupements cohérents avec les lignes
      expect(customer.total_cents).toBe(
        sum(customerPage.items, 'amount_cents'),
      );
      expect(customer.travel_cents + customer.repair_cents).toBe(
        customer.total_cents,
      );
      expect(customer.repair_subtotal_cents + customer.repair_vat_cents).toBe(
        customer.repair_cents,
      );
      expect(customer.net_total_cents).toBeNull();
      // Camembert : la répartition retombe sur le total
      expect(Object.values(customer.breakdown).reduce((t, v) => t + v, 0)).toBe(
        customer.total_cents,
      );
      // Historique paginé : commence au mois en cours, s'arrête au premier mois d'activité (ce mois-ci)
      const history = (
        await http()
          .get(`/v1/organizations/${clientOrgId}/finances/history`)
          .set(client.auth)
          .expect(200)
      ).body as {
        items: { month: string; total_cents: number; count: number }[];
        next_before: string | null;
      };
      expect(history.items[0]).toMatchObject({
        month: customer.month,
        total_cents: customer.total_cents,
        count: customer.operations_count,
      });
      expect(history.items).toHaveLength(1);
      expect(history.next_before).toBeNull();
      const before = (
        await http()
          .get(`/v1/organizations/${clientOrgId}/finances/history`)
          .query({ before: customer.month })
          .set(client.auth)
          .expect(200)
      ).body as { items: unknown[]; next_before: string | null };
      expect(before).toEqual({ items: [], next_before: null });
      await http()
        .get('/v1/me/finances/history')
        .query({ limit: 0 })
        .set(tech.auth)
        .expect(422);
      // Pagination : une page d'une ligne, puis la suivante
      const first = (
        await http()
          .get(`/v1/organizations/${clientOrgId}/finances/operations`)
          .query({ limit: 1, offset: 0 })
          .set(client.auth)
          .expect(200)
      ).body as Page;
      const second = (
        await http()
          .get(`/v1/organizations/${clientOrgId}/finances/operations`)
          .query({ limit: 1, offset: 1 })
          .set(client.auth)
          .expect(200)
      ).body as Page;
      expect(first.items).toHaveLength(1);
      expect(first.total).toBe(customer.operations_count);
      expect(second.items[0]).toEqual(customerPage.items[1]);
      // Regroupements : 5 premiers + « Autres », le tout retombe sur le total
      const groupTotal = (g: Groups) =>
        g.items.reduce((t, x) => t + x.total_cents, 0) +
        (g.others?.total_cents ?? 0);
      expect(customer.by_equipment!.items.length).toBeLessThanOrEqual(5);
      expect(groupTotal(customer.by_equipment!)).toBe(customer.total_cents);
      expect(groupTotal(customer.by_establishment!)).toBe(customer.total_cents);
      // Export CSV à la demande, généré par l'API
      const csv = await http()
        .get(`/v1/organizations/${clientOrgId}/finances/export`)
        .set(client.auth)
        .expect(200);
      expect(csv.headers['content-type']).toContain('text/csv');
      expect(csv.headers['content-disposition']).toContain(
        `depenses-${customer.month}.csv`,
      );
      expect(csv.text.split('\r\n')[0]).toContain('Montant TTC');

      // Technicien : payé par le client et perçu (commission sur le déplacement seulement)
      const technician = (
        await http().get('/v1/me/finances').set(tech.auth).expect(200)
      ).body as Summary;
      const techPage = (
        await http()
          .get('/v1/me/finances/operations')
          .query({ limit: 100 })
          .set(tech.auth)
          .expect(200)
      ).body as Page;
      const techOps = mine(techPage.items);
      expect(techOps).toHaveLength(2);
      expect(techOps.find((o) => o.kind === 'REPAIR')?.net_cents).toBe(
        quote.version.total_cents,
      );
      expect(
        techOps.every(
          (o) => o.establishment_id === null && o.equipment_id === null,
        ),
      ).toBe(true);
      expect(technician.net_total_cents).toBe(sum(techPage.items, 'net_cents'));
      expect(technician.net_travel_cents).toBe(
        techPage.items
          .filter((o) => o.kind === 'TRAVEL')
          .reduce((t, o) => t + (o.net_cents ?? 0), 0),
      );
      expect(technician.by_equipment).toBeNull();
      const techCsv = await http()
        .get('/v1/me/finances/export')
        .set(tech.auth)
        .expect(200);
      expect(techCsv.text).toContain('Perçu');

      // Cloisonnement : rien pour un autre technicien, ni l'organisation d'un autre
      const otherPage = (
        await http()
          .get('/v1/me/finances/operations')
          .set(rival.auth)
          .expect(200)
      ).body as Page;
      expect(mine(otherPage.items)).toEqual([]);
      await http()
        .get(`/v1/organizations/${clientOrgId}/finances/operations`)
        .set(rival.auth)
        .expect((res) => expect([403, 404]).toContain(res.status));
      await http()
        .get(`/v1/organizations/${clientOrgId}/finances`)
        .set(rival.auth)
        .expect((res) => expect([403, 404]).toContain(res.status));
      // Mois passé : vide ; format refusé (422, convention de validation)
      const past = (
        await http()
          .get(`/v1/organizations/${clientOrgId}/finances`)
          .query({ month: '2020-01' })
          .set(client.auth)
          .expect(200)
      ).body as Summary;
      expect(past).toMatchObject({
        month: '2020-01',
        total_cents: 0,
        operations_count: 0,
      });
      await http()
        .get('/v1/me/finances')
        .query({ month: '2026-13' })
        .set(tech.auth)
        .expect(422);
    });

    it('intervention planifiée : code du restaurateur, erreurs comptées, blocage, nouveau code', async () => {
      const ids = await quoted('Four planifié');
      await http()
        .post(`/v1/quotes/${ids.quote.id}/schedule`)
        .set(client.auth)
        .expect(200);
      const chosen = (
        await http()
          .post(`/v1/quotes/${ids.quote.id}/choose-slot`)
          .set(client.auth)
          .send({ slot_id: ids.quote.version.slots[0].id })
          .expect(200)
      ).body as Quoted;
      expect(chosen.start_code?.code).toMatch(/^[0-9]{4}$/);
      // Même code sur la demande, pour le démarrage planifié
      const onRequest = await http()
        .get(`/v1/service-requests/${ids.requestId}/start-code`)
        .set(client.auth)
        .expect(200);
      expect(onRequest.body).toMatchObject({
        start_code: {
          code: chosen.start_code!.code,
          purpose: 'SCHEDULED_START',
        },
      });
      expect(chosen.allowed_actions).toContain('renew_start_code');
      const startCode = chosen.start_code!.code;
      // Jamais montré au technicien
      const techView = await http()
        .get(`/v1/assignments/${ids.assignmentId}/quote`)
        .set(tech.auth)
        .expect(200);
      expect((techView.body as Quoted).start_code).toBeNull();
      // Le code (4 chiffres au hasard) ne doit apparaître comme valeur nulle part ; entre guillemets, pour ne pas
      // le confondre avec un montant qui contient les mêmes chiffres (ex. 1760 dans 31760)
      expect(JSON.stringify(techView.body)).not.toContain(`"${startCode}"`);

      const start = (body: object) =>
        http()
          .post(`/v1/assignments/${ids.assignmentId}/intervention`)
          .set(tech.auth)
          .send(body);
      expect(code(await start({}).expect(422))).toBe('start_code_required');
      expect(code(await start({ start_code: '123456' }).expect(422))).toBe(
        'validation_error',
      );
      const wrong = startCode === '0000' ? '1111' : '0000';
      for (let i = 0; i < 4; i += 1)
        expect(code(await start({ start_code: wrong }).expect(422))).toBe(
          'start_code_invalid',
        );
      expect(code(await start({ start_code: wrong }).expect(409))).toBe(
        'start_code_locked',
      );
      // Bloqué : même le bon code est refusé
      expect(code(await start({ start_code: startCode }).expect(409))).toBe(
        'start_code_locked',
      );
      expect((await clientQuote(ids.requestId)) as Quoted).toMatchObject({
        start_code: { locked: true },
      });
      const renewed = (
        await http()
          .post(`/v1/quotes/${ids.quote.id}/renew-start-code`)
          .set(client.auth)
          .expect(200)
      ).body as Quoted;
      expect(renewed.start_code?.locked).toBe(false);
      const started = (
        await start({ start_code: renewed.start_code!.code }).expect(201)
      ).body as Intervention;
      expect(started.scheduled).toBe(true);
      expect(started).toMatchObject({ start_method: 'CODE' });
      // Démarrée : le code n'est plus affiché ni renouvelable
      const after = (await clientQuote(ids.requestId)) as Quoted;
      expect(after.start_code).toBeNull();
      expect(after.allowed_actions).not.toContain('renew_start_code');
    });

    it('relance du technicien toutes les 3 h tant que l’intervention n’est pas terminée (R22)', async () => {
      const service = app.get(InterventionsService);
      const in3h = new Date(Date.now() + 3 * 3_600_000 + 60_000);
      expect(await service.remind(in3h)).toBe(1);
      // Une seule relance par période, même si le passage revient
      expect(await service.remind(in3h)).toBe(0);
      expect(
        await service.remind(new Date(in3h.getTime() + 3 * 3_600_000)),
      ).toBe(1);
      const reminders = await notifications(tech, 'intervention.reminder');
      expect(reminders).toHaveLength(2);
    });

    it('intervention planifiée : 10 minutes sur place suffisent, sans code', async () => {
      // Arrivé il y a une heure : les positions suivantes restent dans l'ordre du temps
      const ids = await quoted(
        'Four planifié sur place',
        Date.now() - 60 * 60_000,
      );
      await http()
        .post(`/v1/quotes/${ids.quote.id}/schedule`)
        .set(client.auth)
        .expect(200);
      await http()
        .post(`/v1/quotes/${ids.quote.id}/choose-slot`)
        .set(client.auth)
        .send({ slot_id: ids.quote.version.slots[0].id })
        .expect(200);
      const start = () =>
        http()
          .post(`/v1/assignments/${ids.assignmentId}/intervention`)
          .set(tech.auth)
          .send({});
      expect(code(await start().expect(422))).toBe('start_code_required');
      type Mission = {
        scheduled_start: { status: string; confirms_at: string | null } | null;
        allowed_actions: string[];
      };
      const before = (
        await http()
          .get(`/v1/assignments/${ids.assignmentId}`)
          .set(tech.auth)
          .expect(200)
      ).body as Mission;
      expect(before.scheduled_start).toMatchObject({ status: 'NOT_ON_SITE' });
      expect(before.allowed_actions).toContain('send_position');

      // Présence commencée il y a 30 minutes : acquise, mais plus récente (le technicien a pu repartir)
      const from = Date.now() - 30 * 60_000;
      const checking = (await positionAt(
        ids.assignmentId,
        minutesFrom(from, 0),
      )) as unknown as Mission;
      expect(checking.scheduled_start).toMatchObject({ status: 'CHECKING' });
      expect(code(await start().expect(422))).toBe('start_code_required');
      const confirmed = (await positionAt(
        ids.assignmentId,
        minutesFrom(from, 10),
      )) as unknown as Mission;
      expect(confirmed.scheduled_start).toMatchObject({ status: 'CONFIRMED' });
      // La position continue de partir : le démarrage sans code exige d'être encore sur place
      expect(confirmed.allowed_actions).toContain('send_position');
      expect(code(await start().expect(422))).toBe('start_code_required');
      // Une position hors du rayon remet la présence à zéro
      const left = (await requestContext.run({ userId: tech.id }, () =>
        assignmentsService.recordPosition(
          ids.assignmentId,
          tech.id,
          away,
          minutesFrom(from, 11),
        ),
      )) as unknown as Mission;
      expect(left.scheduled_start).toMatchObject({ status: 'NOT_ON_SITE' });
      await positionAt(ids.assignmentId, minutesFrom(from, 12));
      await positionAt(ids.assignmentId, minutesFrom(from, 22));
      expect(code(await start().expect(422))).toBe('start_code_required');
      // De nouveau 10 minutes sur place, et une position à l'instant : démarrage sans code
      const back = (await positionAt(
        ids.assignmentId,
        new Date(),
      )) as unknown as Mission;
      expect(back.scheduled_start).toMatchObject({ status: 'CONFIRMED' });

      const started = (await start().expect(201)).body as Intervention & {
        start_method: string;
      };
      expect(started).toMatchObject({
        scheduled: true,
        start_method: 'PRESENCE',
      });
      // Démarrée : plus de présence comptée, plus de code à donner
      const after = (
        await http()
          .get(`/v1/assignments/${ids.assignmentId}`)
          .set(tech.auth)
          .expect(200)
      ).body as Mission;
      expect(after.scheduled_start).toBeNull();
      expect(
        code(
          await http()
            .post(`/v1/assignments/${ids.assignmentId}/positions`)
            .set(tech.auth)
            .send(near)
            .expect(409),
        ),
      ).toBe('already_arrived');
      const view = await http()
        .get(`/v1/service-requests/${ids.requestId}/start-code`)
        .set(client.auth)
        .expect(200);
      expect(view.body).toEqual({ start_code: null });
    });

    it('clôture avec le seul rapport : devis refusé ; refusée avec un devis accepté', async () => {
      const refused = await quoted('Four refusé');
      expect(
        code(
          await http()
            .post(`/v1/assignments/${refused.assignmentId}/close`)
            .set(tech.auth)
            .expect(409),
        ),
      ).toBe('closure_not_allowed');
      await http()
        .post(`/v1/quotes/${refused.quote.id}/refuse`)
        .set(client.auth)
        .send({ reason: 'Trop cher' })
        .expect(200);
      // Devis refusé : demande clôturée d'office, le technicien n'est plus affecté
      const closedDetail = (
        await http()
          .get(`/v1/service-requests/${refused.requestId}`)
          .set(client.auth)
          .expect(200)
      ).body as { status: string; assignment: { id: string } | null };
      expect(closedDetail.status).toBe('COMPLETED');
      expect(closedDetail.assignment?.id).toBe(refused.assignmentId);
      // Clôture sans devis accepté : prix final = déplacement seul ; mission dans l'historique, rapport seul
      const price = (
        await http()
          .get(`/v1/service-requests/${refused.requestId}/final-price`)
          .set(client.auth)
          .expect(200)
      ).body as {
        quote_total_cents: number | null;
        total_cents: number;
        travel_fee_cents: number;
      };
      expect(price.quote_total_cents).toBeNull();
      expect(price.total_cents).toBe(price.travel_fee_cents);
      const item = (
        await http()
          .get(`/v1/me/interventions/${refused.assignmentId}`)
          .set(tech.auth)
          .expect(200)
      ).body as { outcome: string; place: { kind: string | null } };
      expect(item.outcome).toBe('REPORT_ONLY');
      // Type de lieu encore lisible sur la mission terminée
      expect(item.place.kind).toBe('RESTAURANT');
      await http()
        .post(`/v1/assignments/${refused.assignmentId}/close`)
        .set(tech.auth)
        .expect((res) => expect([403, 404, 409]).toContain(res.status));
      const history = (
        await http()
          .get(`/v1/equipment/${refused.equipmentId}/history`)
          .set(client.auth)
          .expect(200)
      ).body as {
        items: { source: string; kind: string; description: string }[];
      };
      expect(history.items).toContainEqual(
        expect.objectContaining({
          source: 'VERIFIED',
          kind: 'BREAKDOWN',
          description: 'Résistance de sole hors service (circuit ouvert).',
        }),
      );
      // Plus aucune décision sur le devis d'une demande clôturée
      expect(
        code(
          await http()
            .post(`/v1/quotes/${refused.quote.id}/reopen`)
            .set(client.auth)
            .expect(409),
        ),
      ).toBe('request_closed');
    });

    it('positions effacées 48 h après la fin de l’intervention, jamais en cours (R05 g)', async () => {
      const ancienne = await quoted('Four positions anciennes');
      const recente = await quoted('Four positions récentes');
      const enCours = await quoted('Four positions en cours');
      for (const ids of [ancienne, recente]) {
        await http()
          .post(`/v1/quotes/${ids.quote.id}/refuse`)
          .set(client.auth)
          .send({ reason: 'Trop cher' })
          .expect(200);
      }
      const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      const owner = new pg.Client({ connectionString: url.toString() });
      await owner.connect();
      try {
        // Clôturée il y a 3 jours (au-delà de 48 h) ; les deux autres restent dans le délai ou en cours
        await owner.query(
          "UPDATE app.assignments SET ended_at = now() - interval '3 days' WHERE id = $1",
          [ancienne.assignmentId],
        );
        const ids = [ancienne, recente, enCours].map((x) => x.assignmentId);
        const count = async () => {
          const { rows } = await owner.query<{ id: string; n: number }>(
            'SELECT assignment_id AS id, count(*)::int AS n FROM app.assignment_positions WHERE assignment_id = ANY($1::uuid[]) GROUP BY assignment_id',
            [ids],
          );
          return new Map(rows.map((row) => [row.id, row.n]));
        };
        const before = await count();
        for (const id of ids) expect(before.get(id)).toBeGreaterThan(0);

        expect(
          await assignmentsService.purgeEndedPositions(),
        ).toBeGreaterThanOrEqual(before.get(ancienne.assignmentId) ?? 0);
        const after = await count();
        expect(after.get(ancienne.assignmentId)).toBeUndefined();
        expect(after.get(recente.assignmentId)).toBe(
          before.get(recente.assignmentId),
        );
        expect(after.get(enCours.assignmentId)).toBe(
          before.get(enCours.assignmentId),
        );

        // L'API n'efface rien directement : pas de droit DELETE pour app_runtime
        const { rows } = await owner.query<{ allowed: boolean }>(
          "SELECT has_table_privilege('app_runtime', 'app.assignment_positions', 'DELETE') AS allowed",
        );
        expect(rows[0].allowed).toBe(false);
      } finally {
        await owner.end();
      }
    });

    it('photos du compte rendu effacées 7 jours après la clôture (ADR 0025)', async () => {
      const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      const owner = new pg.Client({ connectionString: url.toString() });
      await owner.connect();
      try {
        const photos = (
          (
            await http()
              .get(`/v1/service-requests/${immediate.requestId}/intervention`)
              .set(client.auth)
              .expect(200)
          ).body as Intervention
        ).photos;
        expect(photos.length).toBeGreaterThan(0);
        // Demande terminée (COMPLETED) depuis 8 jours, photos déposées avant
        await owner.query(
          "UPDATE app.service_request_status_history SET occurred_at = occurred_at - interval '8 days' WHERE service_request_id = $1",
          [immediate.requestId],
        );
        await owner.query(
          `UPDATE app.files SET created_at = created_at - interval '8 days'
            WHERE id IN (SELECT file_id FROM app.intervention_photos WHERE intervention_id IN
              (SELECT id FROM app.interventions WHERE service_request_id = $1))`,
          [immediate.requestId],
        );
        await app.get(MediaRetentionService).run();
        const after = (
          (
            await http()
              .get(`/v1/service-requests/${immediate.requestId}/intervention`)
              .set(client.auth)
              .expect(200)
          ).body as { photos: { id: string; expired: boolean }[] }
        ).photos;
        expect(after.every((photo) => photo.expired)).toBe(true);
        const gone = await http()
          .get(
            `/v1/assignments/${immediate.assignmentId}/intervention/photos/${after[0]?.id}/download`,
          )
          .set(tech.auth)
          .expect(410);
        expect(code(gone)).toBe('media_expired');
      } finally {
        await owner.end();
      }
    });
  },
);
