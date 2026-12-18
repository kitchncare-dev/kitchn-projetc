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

/**
 * Avis du restaurateur (F23) : refusé avant la clôture, une seule note par demande (deux notes de 1 à 5 et un
 * commentaire facultatif) par le créateur, dans la semaine ; technicien prévenu, lit l'avis et le signale ;
 * l'administration masque le commentaire. Invisible pour les autres organisations, jamais modifié.
 * Ignoré sans base. Même décor que messages.e2e-spec.ts.
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Avis sur une intervention (e2e)',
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
    let clientOrgId: string;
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

    const reviewPath = (requestId: string) =>
      `/v1/service-requests/${requestId}/review`;
    const techReviewPath = (assignmentId: string) =>
      `/v1/assignments/${assignmentId}/review`;
    const valid = {
      punctuality_rating: 5,
      competence_rating: 4,
      comment: '  Rapide et soigneux  ',
    };

    /** Requête sous le rôle propriétaire (hors RLS) : recule une date pour simuler le temps qui passe. */
    async function asOwner(sql: string, params: unknown[]) {
      const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
      url.searchParams.delete('schema');
      const owner = new pg.Client({ connectionString: url.toString() });
      await owner.connect();
      try {
        await owner.query(sql, params);
      } finally {
        await owner.end();
      }
    }

    async function closed(name: string) {
      const created = await assignedRequest(name);
      await arrive(created.assignmentId);
      await diagnose(created.assignmentId).expect(201);
      await http()
        .post(`/v1/assignments/${created.assignmentId}/close`)
        .set(tech.auth)
        .expect(200);
      return created;
    }

    it('refusé avant la clôture', async () => {
      ids = await assignedRequest('Four avis');
      expect(
        (
          await http()
            .get(reviewPath(ids.requestId))
            .set(client.auth)
            .expect(200)
        ).body,
      ).toEqual({ review: null, deadline: null, allowed_actions: [] });
      expect(
        code(
          await http()
            .post(reviewPath(ids.requestId))
            .set(client.auth)
            .send(valid)
            .expect(409),
        ),
      ).toBe('request_not_completed');
    });

    it('le créateur note une fois après la clôture ; le technicien est prévenu', async () => {
      await arrive(ids.assignmentId);
      await diagnose(ids.assignmentId).expect(201);
      await http()
        .post(`/v1/assignments/${ids.assignmentId}/close`)
        .set(tech.auth)
        .expect(200);
      const state = (
        await http().get(reviewPath(ids.requestId)).set(client.auth).expect(200)
      ).body as { deadline: string; allowed_actions: string[] };
      expect(state.allowed_actions).toEqual(['review']);
      // Liste des demandes à noter (bouton « Noter » de R01) ; demande clôturée datée dans la liste
      const reviewable = async () =>
        (
          (
            await http()
              .get(`/v1/organizations/${clientOrgId}/reviewable-requests`)
              .set(client.auth)
              .expect(200)
          ).body as {
            items: { service_request_id: string; deadline: string }[];
          }
        ).items;
      expect(await reviewable()).toEqual([
        { service_request_id: ids.requestId, deadline: state.deadline },
      ]);
      const closedList = (
        await http()
          .get(`/v1/organizations/${clientOrgId}/service-requests`)
          .query({ phase: 'CLOSED' })
          .set(client.auth)
          .expect(200)
      ).body as { items: { id: string; status: string; closed_at: string }[] };
      expect(closedList.items[0]).toMatchObject({
        id: ids.requestId,
        status: 'COMPLETED',
      });
      expect(Date.parse(closedList.items[0].closed_at)).toBeGreaterThan(
        Date.now() - 60_000,
      );
      const activeList = (
        await http()
          .get(`/v1/organizations/${clientOrgId}/service-requests`)
          .query({ phase: 'ACTIVE' })
          .set(client.auth)
          .expect(200)
      ).body as { items: { id: string; closed_at: string | null }[] };
      expect(activeList.items.some((item) => item.id === ids.requestId)).toBe(
        false,
      );
      expect(activeList.items.every((item) => item.closed_at === null)).toBe(
        true,
      );
      await http()
        .get(`/v1/organizations/${clientOrgId}/service-requests`)
        .query({ phase: 'ENCOURS' })
        .set(client.auth)
        .expect(422);
      // Le technicien n'a rien à noter côté client
      await http()
        .get(`/v1/organizations/${clientOrgId}/reviewable-requests`)
        .set(tech.auth)
        .expect(404);
      // Délai : une semaine après la clôture
      const days = (Date.parse(state.deadline) - Date.now()) / 86_400_000;
      expect(days).toBeGreaterThan(6.9);
      expect(days).toBeLessThanOrEqual(7);

      for (const invalid of [
        { ...valid, punctuality_rating: 0 },
        { ...valid, competence_rating: 6 },
        { ...valid, competence_rating: 3.5 },
        { punctuality_rating: 4 },
        { ...valid, comment: 'x'.repeat(1001) },
      ])
        await http()
          .post(reviewPath(ids.requestId))
          .set(client.auth)
          .send(invalid)
          .expect(422);

      const created = await http()
        .post(reviewPath(ids.requestId))
        .set(client.auth)
        .send(valid)
        .expect(201);
      expect(created.body).toMatchObject({
        punctuality_rating: 5,
        competence_rating: 4,
        comment: 'Rapide et soigneux',
        comment_hidden: false,
        author_first_name: 'Alex',
      });
      expect(
        (
          await http()
            .get(reviewPath(ids.requestId))
            .set(client.auth)
            .expect(200)
        ).body,
      ).toMatchObject({
        review: { punctuality_rating: 5, comment: 'Rapide et soigneux' },
        allowed_actions: [],
      });
      expect(await reviewable()).toEqual([]);
      expect(
        code(
          await http()
            .post(reviewPath(ids.requestId))
            .set(client.auth)
            .send({ punctuality_rating: 1, competence_rating: 1 })
            .expect(409),
        ),
      ).toBe('review_already_given');

      const notes = (
        await http()
          .get('/v1/me/notifications')
          .query({ limit: 100 })
          .set(tech.auth)
          .expect(200)
      ).body as { items: { type: string; link: string | null }[] };
      expect(
        notes.items.filter((n) => n.type === 'review.created'),
      ).toMatchObject([
        { link: `/technicien/affectations/${ids.assignmentId}#avis` },
      ]);
    });

    it('le technicien lit ses avis en détail, sans le nom du client', async () => {
      const mission = (
        await http()
          .get(techReviewPath(ids.assignmentId))
          .set(tech.auth)
          .expect(200)
      ).body as { review: Record<string, unknown> };
      expect(mission.review).toMatchObject({
        assignment_id: ids.assignmentId,
        punctuality_rating: 5,
        competence_rating: 4,
        comment: 'Rapide et soigneux',
        author_first_name: null,
        report: null,
        allowed_actions: ['report'],
      });
      const mine = (
        await http().get('/v1/me/reviews').set(tech.auth).expect(200)
      ).body as {
        total: number;
        punctuality_average: number;
        competence_average: number;
      };
      expect(mine).toMatchObject({
        total: 1,
        punctuality_average: 5,
        competence_average: 4,
      });
      // Un autre technicien ne lit pas cet avis
      await http()
        .get(techReviewPath(ids.assignmentId))
        .set(rival.auth)
        .expect(404);
      expect(
        (await http().get('/v1/me/reviews').set(rival.auth).expect(200)).body,
      ).toMatchObject({ total: 0, punctuality_average: null });
    });

    it('signalement (injure) traité par l’administration : commentaire masqué', async () => {
      await http()
        .post(`${techReviewPath(ids.assignmentId)}/report`)
        .set(rival.auth)
        .send({ reason: 'Intrusion' })
        .expect(404);
      const reported = await http()
        .post(`${techReviewPath(ids.assignmentId)}/report`)
        .set(tech.auth)
        .send({ reason: '  Propos injurieux  ' })
        .expect(200);
      expect(reported.body).toMatchObject({
        report: { resolution: null },
        allowed_actions: [],
      });
      expect(
        code(
          await http()
            .post(`${techReviewPath(ids.assignmentId)}/report`)
            .set(tech.auth)
            .send({})
            .expect(409),
        ),
      ).toBe('review_already_reported');

      // Réservé à l'administration
      await http().get('/v1/admin/review-reports').set(tech.auth).expect(403);
      const open = (
        await http()
          .get('/v1/admin/review-reports')
          .query({ limit: 100 })
          .set(admin.auth)
          .expect(200)
      ).body as { items: { id: string; review_id: string; reason: string }[] };
      const report = open.items.find(
        (item) => item.reason === 'Propos injurieux',
      )!;
      expect(report).toBeDefined();
      const resolved = await http()
        .post(`/v1/admin/review-reports/${report.id}/resolve`)
        .set(admin.auth)
        .send({ resolution: 'COMMENT_HIDDEN' })
        .expect(200);
      expect(resolved.body).toMatchObject({
        resolution: 'COMMENT_HIDDEN',
        comment_hidden: true,
        comment: 'Rapide et soigneux',
      });
      expect(
        code(
          await http()
            .post(`/v1/admin/review-reports/${report.id}/resolve`)
            .set(admin.auth)
            .send({ resolution: 'KEPT' })
            .expect(409),
        ),
      ).toBe('review_report_already_resolved');
      // Les notes restent, le commentaire n'est plus montré
      expect(
        (
          await http()
            .get(reviewPath(ids.requestId))
            .set(client.auth)
            .expect(200)
        ).body,
      ).toMatchObject({
        review: { punctuality_rating: 5, comment: null, comment_hidden: true },
      });
      expect(
        (
          await http()
            .get(techReviewPath(ids.assignmentId))
            .set(tech.auth)
            .expect(200)
        ).body,
      ).toMatchObject({
        review: {
          comment: null,
          comment_hidden: true,
          report: { resolution: 'COMMENT_HIDDEN' },
        },
      });
      const done = (
        await http()
          .get('/v1/admin/review-reports')
          .query({ status: 'RESOLVED', limit: 100 })
          .set(admin.auth)
          .expect(200)
      ).body as { items: { id: string }[] };
      expect(done.items.some((item) => item.id === report.id)).toBe(true);
    });

    it('délai d’une semaine après la clôture', async () => {
      const late = await closed('Four avis tardif');
      await asOwner(
        "UPDATE app.assignments SET ended_at = now() - interval '8 days' WHERE id = $1",
        [late.assignmentId],
      );
      expect(
        (
          await http()
            .get(reviewPath(late.requestId))
            .set(client.auth)
            .expect(200)
        ).body,
      ).toMatchObject({ review: null, allowed_actions: [] });
      expect(
        code(
          await http()
            .post(reviewPath(late.requestId))
            .set(client.auth)
            .send(valid)
            .expect(409),
        ),
      ).toBe('review_period_over');
    });

    it('cloisonnement : ni une autre organisation ni un autre technicien', async () => {
      const intruder = await register('f23.intruder');
      await http()
        .get(reviewPath(ids.requestId))
        .set(intruder.auth)
        .expect(404);
      await http()
        .post(reviewPath(ids.requestId))
        .set(intruder.auth)
        .send(valid)
        .expect(404);
      for (const outsider of [intruder.id, rival.id])
        await asUser(outsider, async () => {
          const { rows } = await runtime.query<{ count: string }>(
            'SELECT count(*) FROM app.service_request_reviews',
          );
          expect(rows[0]!.count).toBe('0');
        });
    });

    it('jamais modifié ni supprimé (hors masquage du commentaire par l’administration)', async () => {
      for (const user of [client.id, tech.id])
        await asUser(user, async () => {
          await expect(
            runtime.query(
              'UPDATE app.service_request_reviews SET punctuality_rating = 1',
            ),
          ).rejects.toThrow(/permission denied/);
        });
      await asUser(client.id, async () => {
        await expect(
          runtime.query(
            'UPDATE app.service_request_reviews SET comment_hidden_at = now() RETURNING id',
          ),
        ).resolves.toMatchObject({ rowCount: 0 });
      });
      await asUser(client.id, async () => {
        await expect(
          runtime.query('DELETE FROM app.service_request_reviews'),
        ).rejects.toThrow(/permission denied/);
      });
    });

    it('fiche du technicien : photo, ville de départ et distance, avis sans leur auteur', async () => {
      // Photo de profil : une image seulement
      expect(
        code(
          await http()
            .put('/v1/me/technician-profile/photo')
            .set(tech.auth)
            .attach('file', PDF, { filename: 'photo.pdf' })
            .expect(422),
        ),
      ).toBe('unsupported_file_type');
      await http()
        .get('/v1/me/technician-profile/photo')
        .set(tech.auth)
        .expect(404);
      const withPhoto = await http()
        .put('/v1/me/technician-profile/photo')
        .set(tech.auth)
        .attach('file', PNG, { filename: 'moi.png' })
        .expect(200);
      expect(withPhoto.body).toMatchObject({ has_photo: true });
      await http()
        .get('/v1/me/technician-profile/photo')
        .set(tech.auth)
        .expect(200);

      const card = await http()
        .get(`/v1/service-requests/${ids.requestId}/technician`)
        .set(client.auth)
        .expect(200);
      const body = card.body as {
        distance_km: number;
        reviews: Record<string, unknown>[];
        ratings: { count: number };
      };
      expect(card.body).toMatchObject({
        technician_profile_id: tech.profileId,
        first_name: 'Alex',
        has_photo: true,
        departure: { city: 'Saint-Mandé', postal_code: postal.saintMande },
        is_favorite: false,
        allowed_actions: ['add_favorite'],
      });
      expect(body.distance_km).toBeGreaterThan(1);
      expect(body.distance_km).toBeLessThan(3);
      expect(body.ratings.count).toBeGreaterThanOrEqual(1);
      // Avis de tous les clients, sans auteur ; commentaire masqué après modération
      const moderated = body.reviews.find(
        (review) => review.punctuality_rating === 5,
      );
      expect(moderated).toMatchObject({ comment: null });
      for (const review of body.reviews)
        expect(Object.keys(review).sort()).toEqual([
          'comment',
          'competence_rating',
          'created_at',
          'id',
          'punctuality_rating',
        ]);
      // Jamais l'adresse ni la position du technicien
      expect(JSON.stringify(card.body)).not.toContain('Artisans');

      await http()
        .get(`/v1/technician-profiles/${tech.profileId}/photo`)
        .set(client.auth)
        .expect(200);
      // Un technicien qui n'a pas servi l'organisation reste invisible
      await http()
        .get(`/v1/technician-profiles/${rival.profileId}/photo`)
        .set(client.auth)
        .expect(404);
      const intruder = await register('f23.card.intruder');
      await http()
        .get(`/v1/service-requests/${ids.requestId}/technician`)
        .set(intruder.auth)
        .expect(404);
      await http()
        .get(`/v1/technician-profiles/${tech.profileId}/photo`)
        .set(intruder.auth)
        .expect(404);
      await asUser(intruder.id, async () => {
        const { rows } = await runtime.query<{ count: string }>(
          'SELECT count(*) FROM app.client_technician_card($1::uuid, NULL, NULL)',
          [tech.profileId],
        );
        expect(rows[0]!.count).toBe('0');
      });

      await http()
        .delete('/v1/me/technician-profile/photo')
        .set(tech.auth)
        .expect(200);
      await http()
        .get(`/v1/technician-profiles/${tech.profileId}/photo`)
        .set(client.auth)
        .expect(404);
    });

    it('favoris : seulement un technicien qui a servi l’organisation, cloisonnés', async () => {
      const favorites = `/v1/organizations/${clientOrgId}/favorite-technicians`;
      expect(
        code(
          await http()
            .put(`${favorites}/${rival.profileId}`)
            .set(client.auth)
            .expect(404),
        ),
      ).toBe('technician_not_found');
      for (let i = 0; i < 2; i++)
        await http()
          .put(`${favorites}/${tech.profileId}`)
          .set(client.auth)
          .expect(204);
      const list = await http().get(favorites).set(client.auth).expect(200);
      expect(list.body).toMatchObject({
        items: [
          {
            technician_profile_id: tech.profileId,
            departure: { city: 'Saint-Mandé' },
          },
        ],
      });
      expect((list.body as { items: unknown[] }).items).toHaveLength(1);
      expect(
        (
          await http()
            .get(`/v1/service-requests/${ids.requestId}/technician`)
            .set(client.auth)
            .expect(200)
        ).body,
      ).toMatchObject({
        is_favorite: true,
        allowed_actions: ['remove_favorite'],
      });

      // Autre organisation : ni la liste, ni l'ajout, ni les lignes en base
      const intruder = await register('f23.fav.intruder');
      await http().get(favorites).set(intruder.auth).expect(404);
      await http()
        .put(`${favorites}/${tech.profileId}`)
        .set(intruder.auth)
        .expect(404);
      await asUser(intruder.id, async () => {
        const { rows } = await runtime.query<{ count: string }>(
          'SELECT count(*) FROM app.favorite_technicians',
        );
        expect(rows[0]!.count).toBe('0');
      });
      // Pas de suppression physique : retrait logique, puis nouvel ajout
      await asUser(client.id, async () => {
        await expect(
          runtime.query('DELETE FROM app.favorite_technicians'),
        ).rejects.toThrow(/permission denied/);
      });
      await http()
        .delete(`${favorites}/${tech.profileId}`)
        .set(client.auth)
        .expect(204);
      expect(
        (await http().get(favorites).set(client.auth).expect(200)).body,
      ).toEqual({ items: [] });
      await http()
        .put(`${favorites}/${tech.profileId}`)
        .set(client.auth)
        .expect(204);
      expect(
        (
          (await http().get(favorites).set(client.auth).expect(200)).body as {
            items: unknown[];
          }
        ).items,
      ).toHaveLength(1);
    });
  },
);
