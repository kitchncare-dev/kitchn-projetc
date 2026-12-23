import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { Geocoder } from '../src/modules/geocoding/geocoder.js';
import { MemoryGeocoder } from '../src/modules/geocoding/memory-geocoder.js';
import { enrollMfa } from './mfa-helper.js';
import { PNG } from './photo-helper.js';

/**
 * Pièces détachées (F31) : le service technique d'un CHR propose ses pièces ; tout utilisateur connecté les cherche,
 * les plus proches d'abord pour un technicien, et obtient les coordonnées. Ignoré sans base.
 */
type Auth = { Authorization: string };
type Account = { id: string; auth: Auth };
type Part = {
  id: string;
  name: string;
  distance_km: number | null;
  seller_name: string;
  has_photo: boolean;
  visible?: boolean;
  located?: boolean;
  allowed_actions?: string[];
};

const PDF = Buffer.from('%PDF-1.7\n% justificatif\n');
const PASSWORD = 'Mot de passe très solide 1!';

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

// Codes postaux réels des Yvelines, propres à ce fichier (géocodeur de test)
const postal = { versailles: '78000', chesnay: '78150', rambouillet: '78120' };

describe.skipIf(!process.env.E2E_HAS_DATABASE)('Pièces détachées (e2e)', () => {
  let app: INestApplication<App>;
  let legalIds: string[];
  let admin: Account;
  let chr: Account;
  let chrOrgId: string;
  let chrProfileId: string;
  let pendingChr: Account;
  let pendingChrOrgId: string;
  let company: Account;
  let companyOrgId: string;
  let tech: Account;
  let customer: Account;
  let customerOrgId: string;
  let typeId: string;
  let partId: string;
  const marker = randomUUID().slice(0, 8);

  const http = () => request(app.getHttpServer());
  const code = (res: request.Response) => (res.body as { code: string }).code;
  const nextYear = `${new Date().getUTCFullYear() + 1}-12-31`;

  async function register(prefix: string): Promise<Account> {
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email: `${prefix}.${randomUUID()}@example.com`,
        password: PASSWORD,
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

  /** Dossier technicien déposé, et accepté sauf `accept: false`. */
  async function dossier(
    account: Account,
    structure: string | undefined,
    accept = true,
  ): Promise<{ profileId: string; organizationId: string }> {
    const created = await http()
      .post('/v1/me/technician-profile')
      .set(account.auth)
      .send({
        legal_name: `Service ${randomUUID().slice(0, 6)}`,
        siret: randomSiret(),
        address_line1: '4 rue des Artisans',
        postal_code: postal.chesnay,
        city: 'Le Chesnay',
        ...(structure ? { structure } : {}),
      })
      .expect(201);
    const body = created.body as {
      id: string;
      organization: { id: string };
    };
    if (accept) {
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
          .post(`/v1/admin/technician-profiles/${body.id}/${action}`)
          .set(admin.auth)
          .send({})
          .expect(200);
    }
    return { profileId: body.id, organizationId: body.organization.id };
  }

  const part = (overrides: Record<string, unknown> = {}) => ({
    name: `Thermostat ${marker}`,
    reference: `TH-55 ${marker}`,
    brand: 'Rational',
    equipment_type_id: typeId,
    condition: 'NEW',
    quantity: 2,
    price_cents: 4500,
    description: 'Neuf, sous blister',
    address_line1: '1 rue de la Paroisse',
    postal_code: postal.versailles,
    city: 'Versailles',
    contact_name: 'Service technique',
    contact_phone: '01 39 00 00 00',
    ...overrides,
  });

  const search = async (auth: Auth, query: Record<string, string>) =>
    (
      await http()
        .get('/v1/spare-parts')
        .query({ limit: 100, ...query })
        .set(auth)
        .expect(200)
    ).body as {
      items: Part[];
      total: number;
      distance_from: string | null;
    };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const geocoder = app.get(Geocoder) as MemoryGeocoder;
    geocoder.register(postal.versailles, {
      latitude: 48.8049,
      longitude: 2.1204,
    });
    geocoder.register(postal.chesnay, { latitude: 48.8222, longitude: 2.1226 });
    geocoder.register(postal.rambouillet, {
      latitude: 48.6436,
      longitude: 1.8295,
    });

    const legal = await http().get('/v1/legal-documents/current').expect(200);
    legalIds = (legal.body as { id: string }[]).map((doc) => doc.id);
    admin = await register('parts.admin');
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
          .send({ category_id: cooking.id, name: `Four pièces ${marker}` })
          .expect(201)
      ).body as { id: string }
    ).id;

    chr = await register('parts.chr');
    ({ organizationId: chrOrgId, profileId: chrProfileId } = await dossier(
      chr,
      'CHR',
    ));
    pendingChr = await register('parts.pending');
    ({ organizationId: pendingChrOrgId } = await dossier(
      pendingChr,
      'CHR',
      false,
    ));
    company = await register('parts.company');
    ({ organizationId: companyOrgId } = await dossier(company, 'COMPANY'));

    // Un technicien indépendant avec sa zone au Chesnay : distance calculée
    tech = await register('parts.tech');
    await dossier(tech, undefined);
    await http()
      .put('/v1/me/technician-profile/service-area')
      .set(tech.auth)
      .send({
        address_line1: '4 rue des Artisans',
        postal_code: postal.chesnay,
        city: 'Le Chesnay',
        radius_km: 10,
      })
      .expect(200);

    customer = await register('parts.customer');
    customerOrgId = (
      (
        await http()
          .post('/v1/organizations')
          .set(customer.auth)
          .send({ type: 'CUSTOMER', legal_name: 'Brasserie des pièces' })
          .expect(201)
      ).body as { id: string }
    ).id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('seul le service technique d’un CHR propose des pièces', async () => {
    expect(
      code(
        await http()
          .post(`/v1/organizations/${companyOrgId}/spare-parts`)
          .set(company.auth)
          .send(part())
          .expect(409),
      ),
    ).toBe('spare_parts_chr_only');
    // Un restaurateur n'a pas la permission (403) ; hors du CHR, l'organisation est introuvable (404)
    await http()
      .post(`/v1/organizations/${customerOrgId}/spare-parts`)
      .set(customer.auth)
      .send(part())
      .expect(403);
    await http()
      .post(`/v1/organizations/${chrOrgId}/spare-parts`)
      .set(company.auth)
      .send(part())
      .expect(404);
  });

  it('le CHR publie une pièce ; champs contrôlés', async () => {
    await http()
      .post(`/v1/organizations/${chrOrgId}/spare-parts`)
      .set(chr.auth)
      .send(part({ quantity: 0 }))
      .expect(422);
    expect(
      code(
        await http()
          .post(`/v1/organizations/${chrOrgId}/spare-parts`)
          .set(chr.auth)
          .send(part({ equipment_type_id: randomUUID() }))
          .expect(422),
      ),
    ).toBe('equipment_type_not_found');
    const created = (
      await http()
        .post(`/v1/organizations/${chrOrgId}/spare-parts`)
        .set(chr.auth)
        .set('Idempotency-Key', randomUUID())
        .send(part())
        .expect(201)
    ).body as Part;
    partId = created.id;
    expect(created).toMatchObject({
      visible: true,
      located: true,
      has_photo: false,
    });
    expect(created.allowed_actions).not.toContain('remove_photo');
    const own = (
      await http()
        .get(`/v1/organizations/${chrOrgId}/spare-parts`)
        .set(chr.auth)
        .expect(200)
    ).body as { items: Part[]; visible: boolean };
    expect(own.visible).toBe(true);
    expect(own.items.map((p) => p.id)).toContain(partId);

    // Un CHR au dossier non accepté peut préparer ses pièces, invisibles des autres
    const hidden = (
      await http()
        .post(`/v1/organizations/${pendingChrOrgId}/spare-parts`)
        .set(pendingChr.auth)
        .send(part({ name: `Joint caché ${marker}` }))
        .expect(201)
    ).body as Part;
    expect(hidden.visible).toBe(false);
    // Il voit la photo de la pièce qu'il prépare ; les autres non
    await http()
      .put(
        `/v1/organizations/${pendingChrOrgId}/spare-parts/${hidden.id}/photo`,
      )
      .set(pendingChr.auth)
      .attach('file', PNG, { filename: 'joint.png', contentType: 'image/png' })
      .expect(200);
    await http()
      .get(`/v1/spare-parts/${hidden.id}/photo`)
      .set(pendingChr.auth)
      .expect(200);
    await http()
      .get(`/v1/spare-parts/${hidden.id}/photo`)
      .set(tech.auth)
      .expect(404);
    expect(
      (await search(tech.auth, { q: `Joint caché ${marker}` })).total,
    ).toBe(0);
    await http().get(`/v1/spare-parts/${hidden.id}`).set(tech.auth).expect(404);
  });

  it('tout utilisateur connecté la trouve ; le technicien voit la distance ; coordonnées à part', async () => {
    const byTech = await search(tech.auth, { q: `thermostat ${marker}` });
    expect(byTech.total).toBe(1);
    const [found] = byTech.items;
    expect(found).toMatchObject({ id: partId });
    expect(found!.distance_km).toBeGreaterThan(1);
    expect(found!.distance_km).toBeLessThan(3);
    expect(found!.seller_name).toMatch(/^Service /);
    // Ni téléphone ni adresse dans la liste et le détail
    const detail = (
      await http().get(`/v1/spare-parts/${partId}`).set(tech.auth).expect(200)
    ).body as Part;
    for (const payload of [byTech, detail]) {
      expect(JSON.stringify(payload)).not.toContain('01 39 00 00 00');
      expect(JSON.stringify(payload)).not.toContain('rue de la Paroisse');
    }
    // Référence sans espaces ni tirets, casse ignorée ; filtres par type et département
    expect((await search(tech.auth, { q: `th55${marker}` })).total).toBe(1);
    expect(
      (await search(tech.auth, { q: marker, equipment_type_id: typeId })).total,
    ).toBe(1);
    expect(
      (await search(tech.auth, { q: marker, department: '75' })).total,
    ).toBe(0);
    expect(
      (await search(tech.auth, { q: '%' })).items.every((p) =>
        p.name.includes('%'),
      ),
    ).toBe(true);

    // Un restaurateur la trouve aussi, sans distance
    const byCustomer = await search(customer.auth, {
      q: `thermostat ${marker}`,
    });
    expect(byCustomer.items[0]).toMatchObject({
      id: partId,
      distance_km: null,
    });

    const contact = (
      await http()
        .get(`/v1/spare-parts/${partId}/contact`)
        .set(customer.auth)
        .expect(200)
    ).body as Record<string, unknown>;
    expect(contact).toMatchObject({
      contact_name: 'Service technique',
      contact_phone: '01 39 00 00 00',
      address_line1: '1 rue de la Paroisse',
      city: 'Versailles',
    });
    // Lieu localisé : la fiche de la pièce le montre sur une carte, avec « Y aller »
    expect(typeof contact.latitude).toBe('number');
    expect(typeof contact.longitude).toBe('number');
    await http().get('/v1/spare-parts').expect(401);
    await http().get(`/v1/spare-parts/${partId}/contact`).expect(401);
  });

  it('la plus proche d’abord pour un technicien', async () => {
    const far = (
      await http()
        .post(`/v1/organizations/${chrOrgId}/spare-parts`)
        .set(chr.auth)
        .send(
          part({
            name: `Thermostat lointain ${marker}`,
            reference: null,
            address_line1: '2 rue Chasles',
            postal_code: postal.rambouillet,
            city: 'Rambouillet',
          }),
        )
        .expect(201)
    ).body as Part;
    const ids = (await search(tech.auth, { q: `thermostat` })).items.map(
      (p) => p.id,
    );
    expect(ids.indexOf(partId)).toBeLessThan(ids.indexOf(far.id));
    // Les plus récentes d'abord, à la demande : la distance reste affichée
    const recent = await search(tech.auth, { q: 'thermostat', sort: 'RECENT' });
    const recentIds = recent.items.map((p) => p.id);
    expect(recentIds.indexOf(far.id)).toBeLessThan(recentIds.indexOf(partId));
    expect(recent.distance_from).toBe('SERVICE_AREA');
    await http()
      .get('/v1/spare-parts')
      .query({ sort: 'CHEAPEST' })
      .set(tech.auth)
      .expect(422);

    // Un CHR sans zone : depuis son dépôt (lieu de retrait de sa dernière pièce, ici Rambouillet)
    const fromDepot = await search(chr.auth, { q: 'thermostat' });
    expect(fromDepot.distance_from).toBe('DEPOT');
    const depotIds = fromDepot.items.map((p) => p.id);
    expect(depotIds.indexOf(far.id)).toBeLessThan(depotIds.indexOf(partId));

    // Un restaurateur : depuis son établissement, jamais celui d'une autre organisation
    const establishment = (
      await http()
        .post(`/v1/organizations/${customerOrgId}/establishments`)
        .set(customer.auth)
        .send({
          name: 'Le Rambolitain',
          address_line1: '3 rue Chasles',
          postal_code: postal.rambouillet,
          city: 'Rambouillet',
        })
        .expect(201)
    ).body as { id: string };
    const near = await search(customer.auth, {
      q: 'thermostat',
      from_establishment_id: establishment.id,
    });
    expect(near.distance_from).toBe('ESTABLISHMENT');
    const nearIds = near.items.map((p) => p.id);
    expect(nearIds.indexOf(far.id)).toBeLessThan(nearIds.indexOf(partId));
    for (const id of [establishment.id, randomUUID()])
      await http()
        .get('/v1/spare-parts')
        .query({ from_establishment_id: id })
        .set(tech.auth)
        .expect(404);
    await http()
      .post(`/v1/organizations/${chrOrgId}/spare-parts/${far.id}/withdraw`)
      .set(chr.auth)
      .expect(204);
  });

  it('photo : une image seulement, visible de tous ; modifications réservées au CHR', async () => {
    await http()
      .put(`/v1/organizations/${chrOrgId}/spare-parts/${partId}/photo`)
      .set(chr.auth)
      .attach('file', PDF, {
        filename: 'notice.pdf',
        contentType: 'application/pdf',
      })
      .expect(422);
    const withPhoto = (
      await http()
        .put(`/v1/organizations/${chrOrgId}/spare-parts/${partId}/photo`)
        .set(chr.auth)
        .attach('file', PNG, {
          filename: 'piece.png',
          contentType: 'image/png',
        })
        .expect(200)
    ).body as Part;
    expect(withPhoto.has_photo).toBe(true);
    expect(withPhoto.allowed_actions).toContain('remove_photo');
    const link = (
      await http()
        .get(`/v1/spare-parts/${partId}/photo`)
        .set(tech.auth)
        .expect(200)
    ).body as { url: string };
    expect(link.url).toBeTruthy();

    const updated = (
      await http()
        .patch(`/v1/organizations/${chrOrgId}/spare-parts/${partId}`)
        .set(chr.auth)
        .send({ quantity: 1, price_cents: null })
        .expect(200)
    ).body as { quantity: number; price_cents: number | null };
    expect(updated).toMatchObject({ quantity: 1, price_cents: null });
    // Une autre organisation : la pièce n'est pas la sienne
    expect(
      code(
        await http()
          .patch(`/v1/organizations/${pendingChrOrgId}/spare-parts/${partId}`)
          .set(pendingChr.auth)
          .send({ quantity: 5 })
          .expect(404),
      ),
    ).toBe('spare_part_not_found');
  });

  it('suspension du CHR : ses pièces disparaissent ; retrait : plus de pièce, de photo ni de coordonnées', async () => {
    await http()
      .post(`/v1/admin/technician-profiles/${chrProfileId}/suspend`)
      .set(admin.auth)
      .send({ reason: 'Assurance à vérifier' })
      .expect(200);
    expect((await search(tech.auth, { q: marker })).total).toBe(0);
    await http()
      .get(`/v1/spare-parts/${partId}/contact`)
      .set(tech.auth)
      .expect(404);
    await http()
      .post(`/v1/admin/technician-profiles/${chrProfileId}/reinstate`)
      .set(admin.auth)
      .send({ reason: 'Assurance vérifiée' })
      .expect(200);
    expect((await search(tech.auth, { q: `thermostat ${marker}` })).total).toBe(
      1,
    );

    await http()
      .post(`/v1/organizations/${chrOrgId}/spare-parts/${partId}/withdraw`)
      .set(chr.auth)
      .expect(204);
    expect((await search(tech.auth, { q: `thermostat ${marker}` })).total).toBe(
      0,
    );
    for (const path of ['', '/contact', '/photo'])
      await http()
        .get(`/v1/spare-parts/${partId}${path}`)
        .set(tech.auth)
        .expect(404);
    await http()
      .post(`/v1/organizations/${chrOrgId}/spare-parts/${partId}/withdraw`)
      .set(chr.auth)
      .expect(404);
  });
});
