import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { requestContext } from '../src/core/database/request-context.js';
import { DispatchService } from '../src/modules/dispatch/dispatch.service.js';
import { Geocoder } from '../src/modules/geocoding/geocoder.js';
import { MemoryGeocoder } from '../src/modules/geocoding/memory-geocoder.js';
import { TechnicianCoverageService } from '../src/modules/technicians/technician-coverage.service.js';
import { enrollMfa } from './mfa-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; auth: Auth };
type Technician = Account & { profileId: string };
type Offer = {
  id: string;
  status: string;
  service_request_id: string;
  urgency: string;
  equipment: Record<string, unknown>;
  place: Record<string, string | null>;
  distance_km: number | null;
  travel_fee_cents: number;
  technician_fee_cents: number;
  zone: string;
  price_increased: boolean;
  allowed_actions: string[];
};
type ServiceRequest = {
  id: string;
  status: string;
  travel_fee_cents: number | null;
  allowed_actions: string[];
  price_increase: {
    status: string;
    percent: number;
    new_travel_fee_cents: number | null;
  } | null;
  assignment: { id: string; technician: { id: string } } | null;
  dispatch: {
    round: number;
    zone: string;
    price_increased: boolean;
    round_ends_at: string;
  } | null;
};
type Settings = {
  id: string;
  version: number;
  zone_a_km: number;
  zone_b_km: number;
  urgent_wave_minutes: number;
  normal_wave_minutes: number;
  scheduled_wave_minutes: number;
  scheduled_cutoff_hours: number;
  price_increase_percent: number;
  arrival_radius_m: number;
  arrival_minutes: number;
  travel_fee_commission_percent: number;
};
type OnlineStatus = {
  online: boolean;
  source: string | null;
  until: string | null;
  paused_until: string | null;
  changed_at: string | null;
};

const PDF = Buffer.from('%PDF-1.7\n% justificatif\n');

/** SIRET valide aléatoire (clé de Luhn), pour des tests rejouables sur une base partagée. */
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

/** Code postal fictif propre à ce passage (position enregistrée dans le géocodeur en mémoire). */
function randomPostalCode(department: string): string {
  return `${department}${String(100 + randomInt(800)).padStart(3, '0')}`;
}

const minutesFrom = (start: number, minutes: number) =>
  new Date(start + minutes * 60_000);

/**
 * Diffusion des demandes (F14) : vagues par zone, techniciens en ligne / hors ligne, relance plus chère, premier
 * technicien qui accepte, fin sans technicien, cloisonnement des propositions. Ignoré sans base.
 *
 * Établissement à Créteil (94) ; techniciens à Sucy-en-Brie (~5 km, zone A), Évry (~18 km, zone B) et Melun
 * (~32 km, zone C), avec des rayons qui ne couvrent pas les adresses des autres tests (Paris, Lyon).
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Diffusion des demandes (e2e)',
  () => {
    let app: INestApplication<App>;
    let dispatch: DispatchService;
    let legalIds: string[];
    let admin: Account;
    let client: Account;
    let outsider: Account;
    let near: Technician;
    let nearOffline: Technician;
    let middle: Technician;
    let far: Technician;
    let establishmentId: string;
    let typeId: string;
    let urgentId: string;
    let normalId: string;
    let libraryId: string;
    let organizationId: string;

    const creteil = { latitude: 48.7904, longitude: 2.4556 };
    const sucy = { latitude: 48.7697, longitude: 2.5228 };
    const evry = { latitude: 48.629, longitude: 2.441 };
    const melun = { latitude: 48.5393, longitude: 2.6608 };
    const postal = {
      creteil: randomPostalCode('94'),
      sucy: randomPostalCode('94'),
      evry: randomPostalCode('91'),
      melun: randomPostalCode('77'),
    };

    const http = () => request(app.getHttpServer());
    const nextYear = `${new Date().getUTCFullYear() + 1}-12-31`;
    const code = (res: request.Response) => (res.body as { code: string }).code;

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

    /** Technicien validé, compétent sur le type de l'équipement, disponible, positionné. */
    async function technician(
      prefix: string,
      postalCode: string,
      radiusKm: number,
    ): Promise<Technician> {
      const account = await register(prefix);
      const profile = await http()
        .post('/v1/me/technician-profile')
        .set(account.auth)
        .send({
          legal_name: `Froid ${prefix}`,
          siret: randomSiret(),
          address_line1: '4 rue des Artisans',
          postal_code: postalCode,
          city: 'Ville',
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
          postal_code: postalCode,
          city: 'Ville',
          radius_km: radiusKm,
        })
        .expect(200);
      await http()
        .put('/v1/me/technician-profile/availability')
        .set(account.auth)
        .send({ is_available: true, weekly_hours: [] })
        .expect(200);
      return { ...account, profileId };
    }

    async function equipment(libraryId: string, name: string): Promise<string> {
      const res = await http()
        .post(`/v1/libraries/${libraryId}/equipment`)
        .set(client.auth)
        .send({
          equipment_type_id: typeId,
          name,
          thermal_class: 'HOT',
        })
        .expect(201);
      return (res.body as { id: string }).id;
    }

    async function submitRequest(
      equipmentId: string,
      urgency: string,
    ): Promise<ServiceRequest> {
      const draft = await http()
        .post(`/v1/establishments/${establishmentId}/service-requests`)
        .set(client.auth)
        .send({
          equipment_id: equipmentId,
          urgency,
          description: 'Le four ne chauffe plus',
        })
        .expect(201);
      return (
        await http()
          .post(
            `/v1/service-requests/${(draft.body as { id: string }).id}/submit`,
          )
          .set(client.auth)
          .expect(200)
      ).body as ServiceRequest;
    }

    const detail = async (id: string) =>
      (
        await http()
          .get(`/v1/service-requests/${id}`)
          .set(client.auth)
          .expect(200)
      ).body as ServiceRequest;

    /** Propositions du technicien pour une demande donnée (la base est partagée entre les tests). */
    const offersOf = async (
      account: Account,
      serviceRequestId: string,
      status = 'PENDING',
    ) =>
      (
        (
          await http()
            .get('/v1/me/offers')
            .query({ status, limit: 100 })
            .set(account.auth)
            .expect(200)
        ).body as { items: Offer[] }
      ).items.filter((offer) => offer.service_request_id === serviceRequestId);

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

    const offerNotices = async (account: Account, offers: Offer[]) => {
      const ids = new Set(offers.map((offer) => offer.id));
      return (await notifications(account, 'offer.received')).filter((item) =>
        ids.has(item.data?.offer_id as string),
      );
    };

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      dispatch = app.get(DispatchService);
      const geocoder = app.get(Geocoder) as MemoryGeocoder;
      geocoder.register(postal.creteil, creteil);
      geocoder.register(postal.sucy, sucy);
      geocoder.register(postal.evry, evry);
      geocoder.register(postal.melun, melun);

      const legal = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (legal.body as { id: string }[]).map((doc) => doc.id);
      admin = await register('dispatch.admin');
      await enrollMfa(http, admin.auth);
      const prisma = app.get(PrismaService);
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdmin.id },
      });

      // Type d'équipement propre à ce passage : seuls nos techniciens en ont la compétence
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
              name: `Four diffusion ${randomUUID().slice(0, 8)}`,
            })
            .expect(201)
        ).body as { id: string }
      ).id;

      client = await register('dispatch.client');
      outsider = await register('dispatch.outsider');
      const organization = await http()
        .post('/v1/organizations')
        .set(client.auth)
        .send({ type: 'CUSTOMER', legal_name: 'Brasserie de Créteil' })
        .expect(201);
      organizationId = (organization.body as { id: string }).id;
      const establishment = await http()
        .post(`/v1/organizations/${organizationId}/establishments`)
        .set(client.auth)
        .send({
          name: 'Brasserie du Lac',
          address_line1: '1 rue du Lac',
          postal_code: postal.creteil,
          city: 'Créteil',
          contact_name: 'Léa Bernard',
          contact_phone: '0102030405',
          access_instructions: 'Porte de service',
          kind: 'COMPANY_CANTEEN',
        })
        .expect(201);
      expect(establishment.body).toMatchObject({ kind: 'COMPANY_CANTEEN' });
      // Type de lieu inconnu refusé
      await http()
        .post(`/v1/organizations/${organizationId}/establishments`)
        .set(client.auth)
        .send({
          name: 'Lieu inconnu',
          address_line1: '1 rue du Lac',
          postal_code: postal.creteil,
          city: 'Créteil',
          kind: 'SPACESHIP',
        })
        .expect(422);
      establishmentId = (establishment.body as { id: string }).id;
      const library = await http()
        .post(`/v1/establishments/${establishmentId}/libraries`)
        .set(client.auth)
        .send({ name: 'Cuisine' })
        .expect(201);
      libraryId = (library.body as { id: string }).id;
      urgentId = await equipment(libraryId, 'Four à sole');
      normalId = await equipment(libraryId, 'Four mixte');

      near = await technician('dispatch.near', postal.sucy, 6);
      nearOffline = await technician('dispatch.near2', postal.sucy, 6);
      middle = await technician('dispatch.middle', postal.evry, 20);
      far = await technician('dispatch.far', postal.melun, 35);
    });

    afterAll(async () => {
      // Base partagée et conservée : nos techniciens ne doivent plus recevoir les demandes des autres passages
      for (const tech of [near, nearOffline, middle, far].filter(Boolean))
        await http()
          .put('/v1/me/technician-profile/availability')
          .set(tech.auth)
          .send({ is_available: false, weekly_hours: [] });
      await app.close();
    });

    const online = async (tech: Account, value: boolean) =>
      (
        await http()
          .put('/v1/me/technician-profile/online-status')
          .set(tech.auth)
          .send({ online: value })
          .expect(200)
      ).body as OnlineStatus;

    it('en ligne hors horaires : 30 min, prolongées par l’activité ; jamais rétabli une fois écoulé', async () => {
      expect(
        (
          await http()
            .get('/v1/me/technician-profile/online-status')
            .set(near.auth)
            .expect(200)
        ).body,
      ).toEqual({
        online: false,
        source: null,
        until: null,
        paused_until: null,
        changed_at: null,
      });
      const before = Date.now();
      const status = await online(near, true);
      expect(status).toMatchObject({ online: true, source: 'BUTTON' });
      const until = new Date(status.until!).getTime();
      expect(until).toBeGreaterThanOrEqual(before + 29 * 60_000);
      expect(until).toBeLessThanOrEqual(Date.now() + 30 * 60_000 + 1000);
      await http()
        .put('/v1/me/technician-profile/online-status')
        .set(near.auth)
        .send({ online: 'oui' })
        .expect(422);
      // Activité dans l'application : le délai repart pour 30 min
      const beat = (
        await http()
          .post('/v1/me/technician-profile/presence')
          .set(near.auth)
          .expect(200)
      ).body as OnlineStatus;
      expect(new Date(beat.until!).getTime()).toBeGreaterThanOrEqual(until);
      // Délai écoulé : l'activité ne le rétablit pas
      const coverage = app.get(TechnicianCoverageService);
      const later = minutesFrom(Date.now(), 45);
      expect(
        await requestContext.run({ userId: near.id }, () =>
          coverage.heartbeat(near.id, later),
        ),
      ).toMatchObject({ online: false });
      // Sans dossier technicien
      await http()
        .get('/v1/me/technician-profile/online-status')
        .set(client.auth)
        .expect(404);
    });

    it('pendant ses horaires : en ligne d’office, pause jusqu’à la fin de la plage', async () => {
      const allDay = [1, 2, 3, 4, 5, 6, 7].map((weekday) => ({
        weekday,
        start: '00:00',
        end: '24:00',
      }));
      await http()
        .put('/v1/me/technician-profile/availability')
        .set(far.auth)
        .send({ is_available: true, weekly_hours: allDay })
        .expect(200);
      const status = (
        await http()
          .get('/v1/me/technician-profile/online-status')
          .set(far.auth)
          .expect(200)
      ).body as OnlineStatus;
      expect(status).toMatchObject({ online: true, source: 'HOURS' });
      const paused = await online(far, false);
      expect(paused).toMatchObject({ online: false, source: null });
      expect(paused.paused_until).toBe(status.until);
      expect(await online(far, true)).toMatchObject({
        online: true,
        source: 'HOURS',
        paused_until: null,
      });
      // Retour à l'état des autres tests : pas d'horaires, hors ligne
      await http()
        .put('/v1/me/technician-profile/availability')
        .set(far.auth)
        .send({ is_available: true, weekly_hours: [] })
        .expect(200);
      expect(await online(far, false)).toMatchObject({ online: false });
    });

    it('paramètres de diffusion : lecture et modification par l’administration, versionnées', async () => {
      const current = (
        await http()
          .get('/v1/admin/dispatch-settings')
          .set(admin.auth)
          .expect(200)
      ).body as Settings;
      expect(current.zone_a_km).toBeLessThan(current.zone_b_km);
      expect(current.travel_fee_commission_percent).toBe(0);
      await http()
        .get('/v1/admin/dispatch-settings')
        .set(client.auth)
        .expect(403);
      const values = {
        zone_a_km: current.zone_a_km,
        zone_b_km: current.zone_b_km,
        urgent_wave_minutes: current.urgent_wave_minutes,
        normal_wave_minutes: current.normal_wave_minutes,
        scheduled_wave_minutes: current.scheduled_wave_minutes,
        scheduled_cutoff_hours: current.scheduled_cutoff_hours,
        price_increase_percent: current.price_increase_percent,
        arrival_radius_m: current.arrival_radius_m,
        arrival_minutes: current.arrival_minutes,
        travel_fee_commission_percent: current.travel_fee_commission_percent,
      };
      expect(
        code(
          await http()
            .put('/v1/admin/dispatch-settings')
            .set(admin.auth)
            .send({ ...values, zone_a_km: values.zone_b_km })
            .expect(422),
        ),
      ).toBe('invalid_dispatch_zones');
      await http()
        .put('/v1/admin/dispatch-settings')
        .set(admin.auth)
        .send({ ...values, price_increase_percent: 0 })
        .expect(422);
      await http()
        .put('/v1/admin/dispatch-settings')
        .set(admin.auth)
        .send({ ...values, travel_fee_commission_percent: 101 })
        .expect(422);
      await http()
        .put('/v1/admin/dispatch-settings')
        .set(client.auth)
        .send(values)
        .expect(403);
      // Mêmes valeurs (la base est partagée) : nouvelle version, tracée
      const saved = (
        await http()
          .put('/v1/admin/dispatch-settings')
          .set(admin.auth)
          .send(values)
          .expect(200)
      ).body as Settings;
      expect(saved.version).toBeGreaterThan(current.version);
      expect(saved).toMatchObject(values);
      const audit = (
        await http()
          .get('/v1/admin/audit-logs')
          .query({ action: 'dispatch_settings.updated', limit: 100 })
          .set(admin.auth)
          .expect(200)
      ).body as { items: { resource_id: string | null }[] };
      expect(audit.items.map((item) => item.resource_id)).toContain(saved.id);
    });

    it('demande urgente : tous les techniciens la voient dès l’envoi, la vague décide qui est prévenu', async () => {
      const start = Date.now();
      const submitted = await submitRequest(urgentId, 'URGENT');
      urgentId = submitted.id;
      expect(submitted).toMatchObject({
        status: 'SUBMITTED',
        dispatch: { round: 1, zone: 'A', price_increased: false },
        price_increase: null,
      });
      const fee = submitted.travel_fee_cents!;

      // Vague A : tous les techniciens compatibles ont la proposition, chacun avec sa zone
      const [nearOffer] = await offersOf(near, urgentId);
      const [offlineOffer] = await offersOf(nearOffline, urgentId);
      const [middleOffer] = await offersOf(middle, urgentId);
      const [farOffer] = await offersOf(far, urgentId);
      expect(nearOffer).toMatchObject({
        urgency: 'URGENT',
        zone: 'A',
        travel_fee_cents: fee,
        technician_fee_cents: fee,
        price_increased: false,
        allowed_actions: ['accept', 'decline'],
        equipment: expect.objectContaining({ display_name: 'Four à sole' }),
        place: {
          city: 'Créteil',
          postal_code: postal.creteil,
          name: null,
          address_line1: null,
          address_line2: null,
          contact_name: null,
          contact_phone: null,
          access_instructions: null,
          // Type de lieu montré avant l'acceptation
          kind: 'COMPANY_CANTEEN',
        },
      });
      expect(nearOffer.distance_km).toBeGreaterThan(4);
      expect(nearOffer.distance_km).toBeLessThan(7);
      expect(offlineOffer).toMatchObject({ zone: 'A' });
      expect(middleOffer).toMatchObject({ zone: 'B' });
      expect(farOffer).toMatchObject({ zone: 'C' });
      // Seul le technicien en ligne de la zone atteinte est prévenu
      expect(await offerNotices(near, [nearOffer])).toHaveLength(1);
      expect(await offerNotices(nearOffline, [offlineOffer])).toHaveLength(0);
      expect(await offerNotices(middle, [middleOffer])).toHaveLength(0);

      // Hors ligne : la proposition est visible mais ne peut pas être acceptée
      expect(
        code(
          await http()
            .post(`/v1/offers/${offlineOffer.id}/accept`)
            .set(nearOffline.auth)
            .expect(409),
        ),
      ).toBe('technician_offline');

      // Vague encore ouverte : rien ne bouge
      await dispatch.advance(urgentId, minutesFrom(start, 5));
      expect((await detail(urgentId)).dispatch).toMatchObject({ round: 1 });

      // Vague B (cumulative) : le technicien de la zone B, hors ligne, n'est pas prévenu…
      await dispatch.advance(urgentId, minutesFrom(start, 11));
      expect((await detail(urgentId)).dispatch).toMatchObject({
        round: 2,
        zone: 'B',
      });
      expect(await offerNotices(middle, [middleOffer])).toHaveLength(0);
      // … jusqu'à ce qu'il passe en ligne : prévenu aussitôt
      await online(middle, true);
      expect(await offerNotices(middle, [middleOffer])).toHaveLength(1);
      expect(await offersOf(near, urgentId)).toHaveLength(1);
      expect(await offerNotices(near, [nearOffer])).toHaveLength(1);

      // Vague C : relance plus chère proposée ; le technicien hors ligne n'est pas prévenu (2026-12-10)
      await dispatch.advance(urgentId, minutesFrom(start, 22));
      const atC = await detail(urgentId);
      expect(atC).toMatchObject({
        status: 'SUBMITTED',
        dispatch: { round: 3, zone: 'C' },
        price_increase: { status: 'PROPOSED', percent: 15 },
      });
      expect(atC.price_increase!.new_travel_fee_cents).toBe(
        Math.round((fee * 115) / 10000) * 100,
      );
      expect(atC.allowed_actions).toEqual(
        expect.arrayContaining([
          'cancel',
          'accept_price_increase',
          'decline_price_increase',
        ]),
      );
      expect(await offerNotices(far, [farOffer])).toHaveLength(0);
      expect(
        await notifications(client, 'service_request.price_increase_proposed'),
      ).toHaveLength(1);
      await online(middle, false);
    });

    it('les propositions ne sont visibles que du technicien concerné', async () => {
      const [nearOffer] = await offersOf(near, urgentId);
      for (const account of [client, outsider, middle])
        expect(
          code(
            await http()
              .get(`/v1/offers/${nearOffer.id}`)
              .set(account.auth)
              .expect(404),
          ),
        ).toBe('offer_not_found');
      await http()
        .post(`/v1/offers/${nearOffer.id}/accept`)
        .set(middle.auth)
        .expect(404);
      expect(await offersOf(client, urgentId)).toEqual([]);
      // Le client ne lit pas les propositions en base (RLS), même par la demande
      const prisma = app.get(PrismaService);
      expect(
        await prisma.client.technicianOffer.count({
          where: { serviceRequestId: urgentId },
        }),
      ).toBe(0);
    });

    type MapPoint = {
      kind: string;
      id: string;
      service_request_id: string;
      latitude: number;
      longitude: number;
      distance_km: number | null;
      in_zone: boolean | null;
      technician_fee_cents: number | null;
      city: string;
      equipment: string;
      request_status: string | null;
    };
    const missionMap = async (account: Account, query = {}) =>
      (
        await http()
          .get('/v1/me/mission-map')
          .query(query)
          .set(account.auth)
          .expect(200)
      ).body as {
        center: { latitude: number; longitude: number; source: string } | null;
        start: { latitude: number; source: string } | null;
        zone_center: {
          latitude: number;
          longitude: number;
          source: string;
        } | null;
        radius_km: number | null;
        points: MapPoint[];
        unlocated_count: number;
      };

    it('mini-carte : propositions en attente à leur position exacte, autour de la zone ou de la position actuelle', async () => {
      const [nearOffer] = await offersOf(near, urgentId);
      const map = await missionMap(near);
      expect(map.center).toMatchObject({ source: 'SERVICE_AREA', ...sucy });
      expect(map.radius_km).toBe(6);
      const point = map.points.find((p) => p.service_request_id === urgentId);
      expect(point).toMatchObject({
        kind: 'OFFER',
        id: nearOffer.id,
        ...creteil,
        city: 'Créteil',
        equipment: 'Four à sole',
        request_status: null,
        in_zone: true,
      });
      expect(point!.technician_fee_cents).toBe(nearOffer.technician_fee_cents);
      expect(point!.technician_fee_cents).toBeGreaterThan(0);
      // Point de départ toujours renvoyé, même centré sur la position
      expect(map.start).toMatchObject({ source: 'SERVICE_AREA', ...sucy });
      // Créteil est à environ 5,3 km de Sucy
      expect(point!.distance_km).toBeGreaterThan(4.5);
      expect(point!.distance_km).toBeLessThan(6);

      // Centrée sur la position actuelle (à Créteil) : distance quasi nulle
      const here = await missionMap(near, creteil);
      expect(here.center).toMatchObject({ source: 'POSITION', ...creteil });
      expect(
        here.points.find((p) => p.service_request_id === urgentId)!.distance_km,
      ).toBe(0);

      // La zone suit la position : depuis Melun (environ 30 km), la même demande est hors zone
      const away = await missionMap(near, melun);
      const farPoint = away.points.find(
        (p) => p.service_request_id === urgentId,
      )!;
      expect(farPoint.distance_km).toBeGreaterThan(6);
      expect(farPoint.in_zone).toBe(false);
      expect(away.zone_center).toMatchObject({ source: 'POSITION', ...melun });

      // Zone fixée sur le point de départ : le technicien reste à Melun, la zone reste à Sucy
      const anchored = await missionMap(near, { ...melun, zone: 'START' });
      expect(anchored.center).toMatchObject({ source: 'POSITION', ...melun });
      expect(anchored.start).toMatchObject({ source: 'SERVICE_AREA', ...sucy });
      expect(anchored.zone_center).toMatchObject({
        source: 'SERVICE_AREA',
        ...sucy,
      });
      const anchoredPoint = anchored.points.find(
        (p) => p.service_request_id === urgentId,
      )!;
      expect(anchoredPoint.distance_km).toBe(farPoint.distance_km);
      expect(anchoredPoint.in_zone).toBe(true);
      await http()
        .get('/v1/me/mission-map')
        .query({ zone: 'AILLEURS' })
        .set(near.auth)
        .expect(422);

      // Position incomplète ou invalide refusée
      expect(
        code(
          await http()
            .get('/v1/me/mission-map')
            .query({ latitude: 48.79 })
            .set(near.auth)
            .expect(400),
        ),
      ).toBe('position_incomplete');
      await http()
        .get('/v1/me/mission-map')
        .query({ latitude: 120, longitude: 2 })
        .set(near.auth)
        .expect(422);

      // Le restaurateur et un autre utilisateur n'ont pas de carte ; un technicien d'une autre zone ne voit pas ce point s'il n'a pas la proposition
      await http().get('/v1/me/mission-map').set(client.auth).expect(404);
      await http().get('/v1/me/mission-map').set(outsider.auth).expect(404);
      const otherIds = new Set(
        (await offersOf(middle, urgentId)).map((offer) => offer.id),
      );
      for (const p of (await missionMap(middle)).points.filter(
        (p) => p.service_request_id === urgentId,
      ))
        expect(otherIds.has(p.id)).toBe(true);
    });

    it('relance plus chère acceptée : nouveaux frais, nouvelle recherche depuis la zone A', async () => {
      const before = await detail(urgentId);
      const accepted = (
        await http()
          .post(`/v1/service-requests/${urgentId}/price-increase/accept`)
          .set(client.auth)
          .expect(200)
      ).body as ServiceRequest;
      expect(accepted).toMatchObject({
        status: 'SUBMITTED',
        travel_fee_cents: before.price_increase!.new_travel_fee_cents,
        price_increase: { status: 'ACCEPTED' },
        dispatch: { round: 4, zone: 'A', price_increased: true },
      });
      expect(
        code(
          await http()
            .post(`/v1/service-requests/${urgentId}/price-increase/accept`)
            .set(client.auth)
            .expect(409),
        ),
      ).toBe('no_price_increase_proposed');

      // Anciennes propositions retirées, nouvelles au nouveau prix pour tous
      expect(await offersOf(far, urgentId, 'WITHDRAWN')).toHaveLength(1);
      const [farOffer] = await offersOf(far, urgentId);
      expect(farOffer).toMatchObject({
        zone: 'C',
        price_increased: true,
        technician_fee_cents: accepted.travel_fee_cents,
      });
      const [offlineOffer] = await offersOf(nearOffline, urgentId);
      expect(offlineOffer).toMatchObject({ zone: 'A', price_increased: true });
      expect(await offerNotices(nearOffline, [offlineOffer])).toHaveLength(0);
      const [nearOffer] = await offersOf(near, urgentId);
      expect(await offerNotices(near, [nearOffer])).toHaveLength(1);
    });

    it('le premier technicien qui accepte obtient la demande ; les autres ne peuvent plus', async () => {
      const [nearOffer] = await offersOf(near, urgentId);
      const [offlineOffer] = await offersOf(nearOffline, urgentId);
      const res = await http()
        .post(`/v1/offers/${nearOffer.id}/accept`)
        .set(near.auth)
        .expect(200);
      expect(res.body).toMatchObject({
        status: 'ACCEPTED',
        allowed_actions: [],
        place: {
          name: 'Brasserie du Lac',
          address_line1: '1 rue du Lac',
          contact_name: 'Léa Bernard',
          contact_phone: '0102030405',
          access_instructions: 'Porte de service',
          kind: 'COMPANY_CANTEEN',
        },
      });
      await online(nearOffline, true);
      expect(
        code(
          await http()
            .post(`/v1/offers/${offlineOffer.id}/accept`)
            .set(nearOffline.auth)
            .expect(409),
        ),
      ).toBe('offer_not_available');
      await online(nearOffline, false);
      expect(await offersOf(nearOffline, urgentId, 'TAKEN')).toHaveLength(1);

      const assigned = await detail(urgentId);
      expect(assigned).toMatchObject({
        status: 'ASSIGNED',
        assignment: { technician: { id: near.id } },
        dispatch: null,
      });
      expect(assigned.allowed_actions).not.toContain('cancel');
      expect(
        await notifications(client, 'service_request.assigned'),
      ).toHaveLength(1);
      // Plus de vague : le passage périodique ne fait rien
      await dispatch.advance(urgentId, minutesFrom(Date.now(), 120));
      expect((await detail(urgentId)).status).toBe('ASSIGNED');
      // Mini-carte : la mission acceptée y figure ; la proposition prise disparaît de celle des autres
      const mission = (await missionMap(near)).points.find(
        (p) => p.service_request_id === urgentId,
      );
      expect(mission).toMatchObject({
        kind: 'ASSIGNMENT',
        request_status: 'ASSIGNED',
        ...creteil,
      });
      expect(
        (await missionMap(nearOffline)).points.some(
          (p) => p.service_request_id === urgentId,
        ),
      ).toBe(false);
    });

    it('demande normale sans preneur : vagues complètes, aucun technicien, relance aux frais du moment, suppression', async () => {
      const start = Date.now();
      const submitted = await submitRequest(normalId, 'NORMAL');
      normalId = submitted.id;
      expect(submitted.dispatch).toMatchObject({ round: 1, zone: 'A' });
      const [offlineOffer] = await offersOf(nearOffline, normalId);
      const declined = await http()
        .post(`/v1/offers/${offlineOffer.id}/decline`)
        .set(nearOffline.auth)
        .expect(200);
      expect(declined.body).toMatchObject({
        status: 'DECLINED',
        allowed_actions: [],
      });

      await dispatch.advance(normalId, minutesFrom(start, 41));
      await dispatch.advance(normalId, minutesFrom(start, 82));
      const atC = await detail(normalId);
      expect(atC).toMatchObject({
        dispatch: { round: 3, zone: 'C' },
        price_increase: null,
      });
      const [farOffer] = await offersOf(far, normalId);
      expect(await offerNotices(far, [farOffer])).toHaveLength(0);

      await dispatch.advance(normalId, minutesFrom(start, 123));
      const ended = await detail(normalId);
      expect(ended).toMatchObject({
        status: 'NO_TECHNICIAN',
        dispatch: null,
        allowed_actions: ['cancel', 'relaunch', 'delete'],
      });
      expect(await offersOf(far, normalId, 'EXPIRED')).toHaveLength(1);
      expect(
        (await notifications(client, 'service_request.no_technician')).filter(
          (item) => item.data?.service_request_id === normalId,
        ),
      ).toHaveLength(1);

      // Relance : nouvelle recherche depuis la zone A, frais recalculés au barème du moment
      const estimate = (
        await http()
          .get(`/v1/establishments/${establishmentId}/travel-fee-estimate`)
          .query({ urgency: 'NORMAL' })
          .set(client.auth)
      ).body as { travel_fee_cents?: number };
      const relaunched = (
        await http()
          .post(`/v1/service-requests/${normalId}/relaunch`)
          .set(client.auth)
          .expect(200)
      ).body as ServiceRequest;
      expect(relaunched).toMatchObject({
        status: 'SUBMITTED',
        price_increase: null,
        dispatch: { round: 4, zone: 'A', price_increased: false },
      });
      if (estimate.travel_fee_cents !== undefined)
        expect(relaunched.travel_fee_cents).toBe(estimate.travel_fee_cents);
      // Nouvelle recherche : le technicien qui avait décliné reçoit une nouvelle proposition
      expect(await offersOf(nearOffline, normalId)).toHaveLength(1);
      expect(
        code(
          await http()
            .post(`/v1/service-requests/${normalId}/relaunch`)
            .set(client.auth)
            .expect(409),
        ),
      ).toBe('request_not_relaunchable');
      // Pendant la recherche : pas de suppression (annuler reste possible)
      expect(
        code(
          await http()
            .delete(`/v1/service-requests/${normalId}`)
            .set(client.auth)
            .expect(409),
        ),
      ).toBe('request_not_deletable');

      const again = Date.now();
      for (const minutes of [41, 82, 123])
        await dispatch.advance(normalId, minutesFrom(again, minutes));
      expect((await detail(normalId)).status).toBe('NO_TECHNICIAN');

      // Suppression : une autre organisation ne la voit pas ; elle disparaît, l'équipement est libéré
      await http()
        .delete(`/v1/service-requests/${normalId}`)
        .set(outsider.auth)
        .expect(404);
      await http()
        .delete(`/v1/service-requests/${normalId}`)
        .set(client.auth)
        .expect(204);
      await http()
        .get(`/v1/service-requests/${normalId}`)
        .set(client.auth)
        .expect(404);
      const list = (
        await http()
          .get(`/v1/organizations/${organizationId}/service-requests`)
          .query({ limit: 100 })
          .set(client.auth)
          .expect(200)
      ).body as { items: { id: string }[] };
      expect(list.items.map((item) => item.id)).not.toContain(normalId);
    });

    it('brouillon supprimé : retiré des listes, équipement libre', async () => {
      const equipmentId = await equipment(libraryId, 'Salamandre');
      const draft = (
        await http()
          .post(`/v1/establishments/${establishmentId}/service-requests`)
          .set(client.auth)
          .send({
            equipment_id: equipmentId,
            urgency: 'NORMAL',
            description: 'Ne chauffe plus',
          })
          .expect(201)
      ).body as ServiceRequest;
      expect(draft.allowed_actions).toContain('delete');
      await http()
        .delete(`/v1/service-requests/${draft.id}`)
        .set(client.auth)
        .expect(204);
      await http()
        .get(`/v1/service-requests/${draft.id}`)
        .set(client.auth)
        .expect(404);
      await http()
        .post(`/v1/establishments/${establishmentId}/service-requests`)
        .set(client.auth)
        .send({
          equipment_id: equipmentId,
          urgency: 'NORMAL',
          description: 'Ne chauffe plus',
        })
        .expect(201);
    });

    it('aucun candidat : la demande reste en recherche pendant chaque vague, puis « aucun technicien »', async () => {
      const tree = (
        await http().get('/v1/catalog/categories').set(admin.auth).expect(200)
      ).body as { name: string; children: { id: string; name: string }[] }[];
      const cooking = tree
        .find((root) => root.name === 'Chaud')!
        .children.find((child) => child.name === 'Cuisson')!;
      // Type que personne ne sait réparer
      const orphanType = (
        await http()
          .post('/v1/admin/catalog/equipment-types')
          .set(admin.auth)
          .send({
            category_id: cooking.id,
            name: `Rôtissoire ${randomUUID().slice(0, 8)}`,
          })
          .expect(201)
      ).body as { id: string };
      const equipmentId = (
        (
          await http()
            .post(`/v1/libraries/${libraryId}/equipment`)
            .set(client.auth)
            .send({
              equipment_type_id: orphanType.id,
              name: 'Rôtissoire',
              thermal_class: 'HOT',
            })
            .expect(201)
        ).body as { id: string }
      ).id;
      const start = Date.now();
      const submitted = await submitRequest(equipmentId, 'NORMAL');
      expect(submitted).toMatchObject({
        status: 'SUBMITTED',
        dispatch: { round: 1, zone: 'A' },
      });
      // Une vague vide n'est pas écourtée
      await dispatch.advance(submitted.id, minutesFrom(start, 5));
      expect((await detail(submitted.id)).dispatch).toMatchObject({
        round: 1,
        zone: 'A',
      });
      await dispatch.advance(submitted.id, minutesFrom(start, 41));
      expect((await detail(submitted.id)).dispatch).toMatchObject({
        round: 2,
        zone: 'B',
      });
      await dispatch.advance(submitted.id, minutesFrom(start, 82));
      await dispatch.advance(submitted.id, minutesFrom(start, 123));
      expect(await detail(submitted.id)).toMatchObject({
        status: 'NO_TECHNICIAN',
        dispatch: null,
      });
      // R02 : l'administration est prévenue
      expect(
        (
          await notifications(admin, 'admin.service_request_no_technician')
        ).filter((item) => item.data?.service_request_id === submitted.id),
      ).toHaveLength(1);
      await http()
        .delete(`/v1/service-requests/${submitted.id}`)
        .set(client.auth)
        .expect(204);
    });

    it('le passage périodique fait avancer toutes les demandes en recherche', async () => {
      // Nouvelle demande, puis passage à +41 min
      const start = Date.now();
      const equipmentId = await equipment(libraryId, 'Four mixte 2');
      const again = await submitRequest(equipmentId, 'NORMAL');
      expect(again.dispatch).toMatchObject({ round: 1, zone: 'A' });
      expect(
        await dispatch.sweep(minutesFrom(start, 41)),
      ).toBeGreaterThanOrEqual(1);
      expect((await detail(again.id)).dispatch).toMatchObject({
        round: 2,
        zone: 'B',
      });
      await http()
        .post(`/v1/service-requests/${again.id}/cancel`)
        .set(client.auth)
        .send({})
        .expect(200);
      expect(await offersOf(middle, again.id, 'WITHDRAWN')).toHaveLength(1);
    });

    it('planning : une seule intervention planifiée par demi-journée (R08, R09)', async () => {
      await online(near, true);
      // Dans 3 jours, heure de Paris (décembre : UTC + 1)
      const day = new Date(Date.now() + 3 * 86_400_000)
        .toISOString()
        .slice(0, 10);
      const scheduled = async (name: string, hour: string) => {
        const equipmentId = await equipment(libraryId, name);
        const draft = await http()
          .post(`/v1/establishments/${establishmentId}/service-requests`)
          .set(client.auth)
          .send({
            equipment_id: equipmentId,
            urgency: 'SCHEDULED',
            scheduled_for: `${day}T${hour}:00+01:00`,
            description: 'Entretien',
          })
          .expect(201);
        return (
          await http()
            .post(
              `/v1/service-requests/${(draft.body as { id: string }).id}/submit`,
            )
            .set(client.auth)
            .expect(200)
        ).body as ServiceRequest;
      };
      const accept = async (requestId: string, status: number) => {
        const [offer] = await offersOf(near, requestId);
        return http()
          .post(`/v1/offers/${offer.id}/accept`)
          .set(near.auth)
          .expect(status);
      };
      const morning = await scheduled('Four planifié 1', '09:00');
      await accept(morning.id, 200);
      const sameMorning = await scheduled('Four planifié 2', '11:30');
      expect(code(await accept(sameMorning.id, 409))).toBe(
        'technician_schedule_conflict',
      );
      const afternoon = await scheduled('Four planifié 3', '14:00');
      await accept(afternoon.id, 200);
      for (const id of [sameMorning.id])
        await http()
          .post(`/v1/service-requests/${id}/cancel`)
          .set(client.auth)
          .send({})
          .expect(200);
    });
  },
);
