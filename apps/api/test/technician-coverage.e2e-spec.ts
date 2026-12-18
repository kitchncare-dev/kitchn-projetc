import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import {
  Geocoder,
  GeocodingUnavailableError,
} from '../src/modules/geocoding/geocoder.js';
import { MemoryGeocoder } from '../src/modules/geocoding/memory-geocoder.js';
import { TechnicianCoverageService } from '../src/modules/technicians/technician-coverage.service.js';
import { enrollMfa } from './mfa-helper.js';
import { runtimeDatabaseUrl } from './runtime-url.js';

type Auth = { Authorization: string };
type Account = { id: string; auth: Auth };
type Coverage = {
  technician_profile_id: string;
  skills: {
    categories: { id: string; name: string }[];
    equipment_types: { id: string; name: string }[];
  };
  service_area: {
    department_code: string;
    location: { latitude: number; longitude: number };
    radius_km: number;
    department_codes: string[];
  } | null;
  availability: {
    is_available: boolean;
    weekly_hours: { weekday: number; start: string; end: string }[];
    time_zone: string;
  };
  upcoming_time_off: { id: string; reason: string | null }[];
  readiness: {
    can_operate: boolean;
    has_skills: boolean;
    has_service_area: boolean;
    is_available: boolean;
    receives_requests: boolean;
  };
  allowed_actions: string[];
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

/** Code postal fictif de métropole propre à ce passage (positions enregistrées dans le géocodeur en mémoire). */
function randomPostalCode(department: string): string {
  return `${department}${String(100 + randomInt(800)).padStart(3, '0')}`;
}

/** Compétences, zone et disponibilités des techniciens (F11). Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Couverture des techniciens (e2e)',
  () => {
    let app: INestApplication<App>;
    let owner: pg.Client;
    let geocoder: MemoryGeocoder;
    let coverageService: TechnicianCoverageService;
    let legalIds: string[];
    let tech: Account;
    let other: Account;
    let restaurateur: Account;
    let admin: Account;
    let profileId: string;
    let coldRootId: string;
    let cookingTypeId: string;
    let unrelatedTypeId: string;
    // Position de départ du technicien (Lyon) et d'un établissement à environ 8 km
    const lyonPostal = randomPostalCode('69');
    const nearPostal = randomPostalCode('69');
    const farPostal = randomPostalCode('13');
    const lyon = { latitude: 45.7458, longitude: 4.8417 };
    const near = { latitude: 45.7797, longitude: 4.9381 };
    const marseille = { latitude: 43.2999, longitude: 5.3841 };

    const http = () => request(app.getHttpServer());
    const nextYear = `${new Date().getUTCFullYear() + 1}-12-31`;

    async function register(): Promise<Account> {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `coverage.${randomUUID()}@example.com`,
          password: 'Mot de passe très solide 1!',
          first_name: 'Jean',
          last_name: 'Dupont',
          accepted_legal_document_ids: legalIds,
        })
        .expect(201);
      const body = res.body as { access_token: string; user: { id: string } };
      return {
        id: body.user.id,
        auth: { Authorization: `Bearer ${body.access_token}` },
      };
    }

    async function registerTechnician(account: Account): Promise<string> {
      const res = await http()
        .post('/v1/me/technician-profile')
        .set(account.auth)
        .send({
          legal_name: 'Dupont Froid',
          siret: randomSiret(),
          address_line1: '4 rue des Artisans',
          postal_code: '69007',
          city: 'Lyon',
        })
        .expect(201);
      return (res.body as { id: string }).id;
    }

    const upload = (type: string, expiresOn?: string) => {
      const req = http()
        .post('/v1/me/technician-profile/documents')
        .set(tech.auth)
        .field('document_type', type);
      if (expiresOn) req.field('expires_on', expiresOn);
      return req
        .attach('file', PDF, {
          filename: `${type.toLowerCase()}.pdf`,
          contentType: 'application/pdf',
        })
        .expect(201);
    };

    const coverage = async (account: Account = tech): Promise<Coverage> =>
      (
        await http()
          .get('/v1/me/technician-profile/coverage')
          .set(account.auth)
          .expect(200)
      ).body as Coverage;

    /** Prochain moment (UTC) correspondant à un jour ISO et une heure de Paris donnés. */
    function nextParisTime(weekday: number, hour: number): Date {
      for (let days = 1; days <= 8; days++) {
        const candidate = new Date(Date.now() + days * 24 * 3600 * 1000);
        const parts = new Intl.DateTimeFormat('en-GB', {
          timeZone: 'Europe/Paris',
          weekday: 'short',
          hour: '2-digit',
          hourCycle: 'h23',
        }).formatToParts(candidate);
        const names = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
        const day = names.indexOf(
          parts.find((part) => part.type === 'weekday')!.value,
        );
        if (day + 1 !== weekday) continue;
        const parisHour = Number(
          parts.find((part) => part.type === 'hour')!.value,
        );
        const result = new Date(
          candidate.getTime() + (hour - parisHour) * 3600 * 1000,
        );
        result.setUTCMinutes(30, 0, 0);
        return result;
      }
      throw new Error('jour introuvable');
    }

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      geocoder = app.get(Geocoder) as MemoryGeocoder;
      geocoder.register(lyonPostal, lyon);
      geocoder.register(nearPostal, near);
      geocoder.register(farPostal, marseille);
      coverageService = app.get(TechnicianCoverageService);
      // Propriétaire de la base (hors RLS) : vérifications directes en base
      owner = new pg.Client({
        connectionString: process.env.E2E_OWNER_DATABASE_URL?.replace(
          '?schema=app',
          '',
        ),
      });
      await owner.connect();

      const legal = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (legal.body as { id: string }[]).map((doc) => doc.id);
      tech = await register();
      other = await register();
      restaurateur = await register();
      admin = await register();
      await enrollMfa(http, admin.auth);
      const prisma = app.get(PrismaService);
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdmin.id },
      });

      const tree = (
        await http().get('/v1/catalog/categories').set(tech.auth).expect(200)
      ).body as {
        id: string;
        name: string;
        children: { id: string; name: string }[];
      }[];
      coldRootId = tree.find((root) => root.name === 'Froid')!.id;
      const cooking = tree
        .find((root) => root.name === 'Chaud')!
        .children.find((child) => child.name === 'Cuisson')!;
      const marker = randomUUID().slice(0, 8);
      const createType = async (name: string) =>
        (
          (
            await http()
              .post('/v1/admin/catalog/equipment-types')
              .set(admin.auth)
              .send({ category_id: cooking.id, name: `${name} ${marker}` })
              .expect(201)
          ).body as { id: string }
        ).id;
      cookingTypeId = await createType('Four à sole');
      unrelatedTypeId = await createType('Salamandre');
    });

    afterAll(async () => {
      await owner.end();
      await app.close();
    });

    it('sans dossier technicien : 404 ; dossier neuf : couverture vide, ne reçoit pas de demandes', async () => {
      const missing = await http()
        .get('/v1/me/technician-profile/coverage')
        .set(tech.auth)
        .expect(404);
      expect((missing.body as { code: string }).code).toBe(
        'technician_profile_not_found',
      );
      profileId = await registerTechnician(tech);
      await registerTechnician(other);
      expect(await coverage()).toMatchObject({
        technician_profile_id: profileId,
        skills: { categories: [], equipment_types: [] },
        service_area: null,
        availability: {
          is_available: false,
          weekly_hours: [],
          time_zone: 'Europe/Paris',
        },
        upcoming_time_off: [],
        readiness: {
          can_operate: false,
          has_skills: false,
          has_service_area: false,
          receives_requests: false,
        },
        allowed_actions: ['update'],
      });
    });

    it('déclare ses compétences : catégories et types du catalogue, remplacement de l’ensemble', async () => {
      const unknown = await http()
        .put('/v1/me/technician-profile/skills')
        .set(tech.auth)
        .send({ category_ids: [randomUUID()], equipment_type_ids: [] })
        .expect(422);
      expect((unknown.body as { code: string }).code).toBe('unknown_skill');
      await http()
        .put('/v1/me/technician-profile/skills')
        .set(tech.auth)
        .send({ category_ids: ['pas-un-uuid'], equipment_type_ids: [] })
        .expect(422);

      const both = await http()
        .put('/v1/me/technician-profile/skills')
        .set(tech.auth)
        .send({
          category_ids: [coldRootId],
          equipment_type_ids: [cookingTypeId, unrelatedTypeId],
        })
        .expect(200);
      const skills = (both.body as Coverage).skills;
      expect(skills.categories.map((category) => category.id)).toEqual([
        coldRootId,
      ]);
      expect(skills.equipment_types.map((type) => type.id).sort()).toEqual(
        [cookingTypeId, unrelatedTypeId].sort(),
      );

      // Retrait puis nouvel ajout : la même ligne est réactivée (pas de suppression)
      await http()
        .put('/v1/me/technician-profile/skills')
        .set(tech.auth)
        .send({ category_ids: [], equipment_type_ids: [cookingTypeId] })
        .expect(200);
      const again = await http()
        .put('/v1/me/technician-profile/skills')
        .set(tech.auth)
        .send({
          category_ids: [coldRootId],
          equipment_type_ids: [cookingTypeId],
        })
        .expect(200);
      expect((again.body as Coverage).readiness.has_skills).toBe(true);
      const rows = await owner.query<{ removed: boolean }>(
        `SELECT removed_at IS NOT NULL AS removed FROM app.technician_skills
         WHERE technician_profile_id = $1 ORDER BY created_at`,
        [profileId],
      );
      expect(rows.rows.map((row) => row.removed).sort()).toEqual([
        false,
        false,
        true,
      ]);
    });

    it('définit sa zone : adresse géocodée en métropole, rayon, départements entiers', async () => {
      const base = {
        address_line1: '4 rue des Artisans',
        city: 'Lyon',
        radius_km: 30,
      };
      const overseas = await http()
        .put('/v1/me/technician-profile/service-area')
        .set(tech.auth)
        .send({ ...base, postal_code: '97400' })
        .expect(422);
      expect((overseas.body as { code: string }).code).toBe(
        'unsupported_territory',
      );
      const notFound = await http()
        .put('/v1/me/technician-profile/service-area')
        .set(tech.auth)
        .send({
          ...base,
          postal_code: lyonPostal,
          address_line1: '1 rue introuvable',
        })
        .expect(422);
      expect((notFound.body as { code: string }).code).toBe(
        'address_not_found',
      );
      for (const invalid of [
        { radius_km: 0 },
        { radius_km: 201 },
        { department_codes: ['20'] },
        { department_codes: ['971'] },
      ])
        await http()
          .put('/v1/me/technician-profile/service-area')
          .set(tech.auth)
          .send({ ...base, postal_code: lyonPostal, ...invalid })
          .expect(422);

      const res = await http()
        .put('/v1/me/technician-profile/service-area')
        .set(tech.auth)
        .send({
          ...base,
          postal_code: lyonPostal,
          department_codes: ['2A', '01'],
        })
        .expect(200);
      expect((res.body as Coverage).service_area).toMatchObject({
        department_code: '69',
        location: lyon,
        radius_km: 30,
        department_codes: ['01', '2A'],
      });

      // Modification : même ligne, nouvelle valeur
      const updated = await http()
        .put('/v1/me/technician-profile/service-area')
        .set(tech.auth)
        .send({
          ...base,
          postal_code: lyonPostal,
          radius_km: 20,
          department_codes: ['01'],
        })
        .expect(200);
      expect((updated.body as Coverage).service_area).toMatchObject({
        radius_km: 20,
        department_codes: ['01'],
      });
    });

    it('déclare sa disponibilité, ses horaires habituels et ses absences', async () => {
      const overlap = await http()
        .put('/v1/me/technician-profile/availability')
        .set(tech.auth)
        .send({
          is_available: true,
          weekly_hours: [
            { weekday: 1, start: '08:00', end: '12:00' },
            { weekday: 1, start: '11:00', end: '14:00' },
          ],
        })
        .expect(422);
      expect((overlap.body as { code: string }).code).toBe(
        'invalid_weekly_hours',
      );
      const res = await http()
        .put('/v1/me/technician-profile/availability')
        .set(tech.auth)
        .send({
          is_available: true,
          weekly_hours: [
            { weekday: 2, start: '08:00', end: '18:00' },
            { weekday: 1, start: '08:00', end: '18:00' },
          ],
        })
        .expect(200);
      expect((res.body as Coverage).availability).toMatchObject({
        is_available: true,
        weekly_hours: [
          { weekday: 1, start: '08:00', end: '18:00' },
          { weekday: 2, start: '08:00', end: '18:00' },
        ],
      });

      const past = await http()
        .post('/v1/me/technician-profile/time-off')
        .set(tech.auth)
        .send({
          starts_at: '2020-01-01T00:00:00Z',
          ends_at: '2020-01-02T00:00:00Z',
        })
        .expect(422);
      expect((past.body as { code: string }).code).toBe('period_in_past');
      const reversed = await http()
        .post('/v1/me/technician-profile/time-off')
        .set(tech.auth)
        .send({
          starts_at: '2099-01-02T00:00:00Z',
          ends_at: '2099-01-01T00:00:00Z',
        })
        .expect(422);
      expect((reversed.body as { code: string }).code).toBe('invalid_period');

      const created = await http()
        .post('/v1/me/technician-profile/time-off')
        .set(tech.auth)
        .send({
          starts_at: '2099-08-01T00:00:00+02:00',
          ends_at: '2099-08-16T00:00:00+02:00',
          reason: 'Congés',
        })
        .expect(201);
      const timeOffId = (created.body as { id: string }).id;
      expect((await coverage()).upcoming_time_off).toEqual([
        expect.objectContaining({ id: timeOffId, reason: 'Congés' }),
      ]);

      // Un autre technicien ne voit ni n'annule cette absence
      const list = await http()
        .get('/v1/me/technician-profile/time-off')
        .set(other.auth)
        .expect(200);
      expect(list.body).toEqual([]);
      await http()
        .post(`/v1/me/technician-profile/time-off/${timeOffId}/cancel`)
        .set(other.auth)
        .expect(404);

      const cancelled = await http()
        .post(`/v1/me/technician-profile/time-off/${timeOffId}/cancel`)
        .set(tech.auth)
        .expect(200);
      expect(
        (cancelled.body as { cancelled_at: string | null }).cancelled_at,
      ).not.toBeNull();
      const twice = await http()
        .post(`/v1/me/technician-profile/time-off/${timeOffId}/cancel`)
        .set(tech.auth)
        .expect(409);
      expect((twice.body as { code: string }).code).toBe(
        'time_off_not_cancellable',
      );
      const history = await http()
        .get('/v1/me/technician-profile/time-off?include_past=true')
        .set(tech.auth)
        .expect(200);
      expect(
        (history.body as { id: string }[]).map((item) => item.id),
      ).toContain(timeOffId);
    });

    it('isole la couverture : invisible pour un autre technicien et un restaurateur, lisible par l’administration', async () => {
      const mine = await coverage(other);
      expect(mine.technician_profile_id).not.toBe(profileId);
      expect(mine.skills.categories).toEqual([]);
      expect(mine.service_area).toBeNull();
      await http()
        .get(`/v1/admin/technician-profiles/${profileId}/coverage`)
        .set(restaurateur.auth)
        .expect(403);
      const seen = await http()
        .get(`/v1/admin/technician-profiles/${profileId}/coverage`)
        .set(admin.auth)
        .expect(200);
      expect(seen.body as Coverage).toMatchObject({
        technician_profile_id: profileId,
        service_area: { department_code: '69' },
        allowed_actions: [],
      });

      // Au niveau de la base : le rôle de l'API, connecté comme un autre compte, ne voit aucune ligne (RLS)
      const runtime = new pg.Client({
        connectionString: runtimeDatabaseUrl(
          (process.env.E2E_OWNER_DATABASE_URL ?? '').replace('?schema=app', ''),
        ),
      });
      await runtime.connect();
      try {
        await runtime.query('BEGIN');
        await runtime.query(`SELECT set_config('app.user_id', $1, true)`, [
          other.id,
        ]);
        for (const table of [
          'technician_skills',
          'technician_service_areas',
          'technician_availability',
          'technician_calendar_blocks',
        ]) {
          const rows = await runtime.query(
            `SELECT 1 FROM app.${table} WHERE technician_profile_id = $1`,
            [profileId],
          );
          expect(rows.rowCount).toBe(0);
        }
        await runtime.query('ROLLBACK');
      } finally {
        await runtime.end();
      }
    });

    it('prépare la recherche des techniciens (F14) : acceptation, compétence, zone, horaires, absences', async () => {
      const monday10 = nextParisTime(1, 10);
      const criteria = {
        location: near,
        departmentCode: '69',
        equipmentTypeId: cookingTypeId,
        at: monday10,
      };
      const ids = async (
        input: Parameters<typeof coverageService.findCandidates>[0],
      ) =>
        (await coverageService.findCandidates(input)).map(
          (candidate) => candidate.technicianProfileId,
        );

      // Pas encore accepté : jamais proposé
      expect(await ids(criteria)).not.toContain(profileId);

      await upload('REGISTRATION');
      await upload('IDENTITY', nextYear);
      await upload('INSURANCE', nextYear);
      await http()
        .post('/v1/me/technician-profile/submit')
        .set(tech.auth)
        .expect(200);
      for (const action of ['start-review', 'accept'])
        await http()
          .post(`/v1/admin/technician-profiles/${profileId}/${action}`)
          .set(admin.auth)
          .send({})
          .expect(200);
      expect((await coverage()).readiness).toMatchObject({
        can_operate: true,
        receives_requests: true,
      });

      const found = await coverageService.findCandidates(criteria);
      const mine = found.find((item) => item.technicianProfileId === profileId);
      expect(mine?.distanceKm).toBeGreaterThan(5);
      expect(mine?.distanceKm).toBeLessThan(12);

      // Compétence par catégorie : un type de la catégorie Froid (racine) est couvert
      expect(
        await ids({
          ...criteria,
          equipmentTypeId: null,
          categoryId: coldRootId,
        }),
      ).toContain(profileId);
      // Type retiré des compétences
      expect(
        await ids({ ...criteria, equipmentTypeId: unrelatedTypeId }),
      ).not.toContain(profileId);
      // Hors rayon (Marseille), département non couvert
      expect(
        await ids({ ...criteria, location: marseille, departmentCode: '13' }),
      ).not.toContain(profileId);
      // Département couvert en entier, même sans position
      expect(
        await ids({ ...criteria, location: null, departmentCode: '01' }),
      ).toContain(profileId);
      // Hors horaires habituels (dimanche) : exclu seulement si les horaires sont vérifiés (demande planifiée) ;
      // sinon candidat quand même (il voit la demande sans notification, 2026-12-10)
      expect(
        await ids({ ...criteria, at: nextParisTime(7, 10), checkHours: true }),
      ).not.toContain(profileId);
      expect(await ids({ ...criteria, at: nextParisTime(7, 10) })).toContain(
        profileId,
      );
      expect(await ids({ ...criteria, at: null })).toContain(profileId);

      // Absence en cours au moment demandé
      await http()
        .post('/v1/me/technician-profile/time-off')
        .set(tech.auth)
        .send({
          starts_at: new Date(monday10.getTime() - 3600 * 1000).toISOString(),
          ends_at: new Date(monday10.getTime() + 3600 * 1000).toISOString(),
        })
        .expect(201);
      expect(await ids(criteria)).not.toContain(profileId);
      expect(
        await ids({
          ...criteria,
          at: new Date(monday10.getTime() + 4 * 3600 * 1000),
        }),
      ).toContain(profileId);

      // Indisponible : plus proposé
      await http()
        .put('/v1/me/technician-profile/availability')
        .set(tech.auth)
        .send({ is_available: false, weekly_hours: [] })
        .expect(200);
      expect(await ids({ ...criteria, at: null })).not.toContain(profileId);
      expect((await coverage()).readiness.receives_requests).toBe(false);
    });

    it('vérifie et géocode l’adresse des établissements : introuvable refusée, service en panne acceptée sans position', async () => {
      const organization = await http()
        .post('/v1/organizations')
        .set(restaurateur.auth)
        .send({ type: 'CUSTOMER', legal_name: 'Brasserie du Port' })
        .expect(201);
      const organizationId = (organization.body as { id: string }).id;
      const created = await http()
        .post(`/v1/organizations/${organizationId}/establishments`)
        .set(restaurateur.auth)
        .send({
          name: 'Brasserie',
          address_line1: '1 rue du Port',
          postal_code: nearPostal,
          city: 'Villeurbanne',
        })
        .expect(201);
      const establishmentId = (created.body as { id: string }).id;
      const position = async () =>
        (
          await owner.query<{ latitude: number | null; geocoded: boolean }>(
            `SELECT app.ST_Y(location::app.geometry) AS latitude, geocoded_at IS NOT NULL AS geocoded
             FROM app.establishments WHERE id = $1`,
            [establishmentId],
          )
        ).rows[0];
      expect(await position()).toEqual({
        latitude: near.latitude,
        geocoded: true,
      });

      // Adresse introuvable : refusée, rien n'est modifié
      const refused = await http()
        .patch(`/v1/establishments/${establishmentId}`)
        .set(restaurateur.auth)
        .send({ address_line1: '3 impasse introuvable', city: 'Grenoble' })
        .expect(422);
      expect((refused.body as { code: string }).code).toBe('address_not_found');
      const unchanged = (
        await http()
          .get(`/v1/establishments/${establishmentId}`)
          .set(restaurateur.auth)
          .expect(200)
      ).body as { address_line1: string; city: string };
      expect(unchanged).toMatchObject({
        address_line1: '1 rue du Port',
        city: 'Villeurbanne',
      });
      expect(await position()).toEqual({
        latitude: near.latitude,
        geocoded: true,
      });
      // À la création aussi : aucun établissement créé
      await http()
        .post(`/v1/organizations/${organizationId}/establishments`)
        .set(restaurateur.auth)
        .send({
          name: 'Annexe',
          address_line1: '9 rue introuvable',
          postal_code: nearPostal,
          city: 'Villeurbanne',
        })
        .expect(422);

      // Service d'adresses en panne : adresse acceptée, position effacée (à localiser plus tard)
      const spy = vi
        .spyOn(geocoder, 'geocode')
        .mockRejectedValueOnce(new GeocodingUnavailableError('test'));
      await http()
        .patch(`/v1/establishments/${establishmentId}`)
        .set(restaurateur.auth)
        .send({ address_line1: '2 rue du Port' })
        .expect(200);
      spy.mockRestore();
      expect(await position()).toEqual({ latitude: null, geocoded: false });

      // Suggestions pendant la saisie (publiques, pour les formulaires d'inscription)
      const suggestions = await http()
        .get('/v1/addresses/suggestions')
        .query({ q: 'rue de rivoli' })
        .expect(200);
      expect(
        (suggestions.body as { items: { postal_code: string }[] }).items[0],
      ).toMatchObject({
        address_line1: '10 Rue de Rivoli',
        postal_code: '75001',
        country_code: 'FR',
      });
      await http()
        .get('/v1/addresses/suggestions')
        .query({ q: 'ab' })
        .expect(422);

      // Adresse du siège de l'organisation : vérifiée aussi
      await http()
        .patch(`/v1/organizations/${organizationId}`)
        .set(restaurateur.auth)
        .send({
          address_line1: '5 allée introuvable',
          postal_code: '69100',
          city: 'Villeurbanne',
        })
        .expect(422);
      await http()
        .patch(`/v1/organizations/${organizationId}`)
        .set(restaurateur.auth)
        .send({
          address_line1: '5 rue du Port',
          postal_code: '69100',
          city: 'Villeurbanne',
        })
        .expect(200);
    });
  },
);
