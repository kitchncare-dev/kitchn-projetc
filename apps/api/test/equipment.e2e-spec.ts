import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { enrollMfa } from './mfa-helper.js';
import { verifyEmail } from './verify-email-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; email: string; auth: Auth };
type Page<T> = { items: T[]; total: number };
type Equipment = {
  id: string;
  version: number;
  display_name: string;
  thermal_class: string;
  establishment: { id: string; name: string };
  library: { id: string; name: string };
  serial_number: string | null;
  archived_at: string | null;
  allowed_actions: string[];
  [key: string]: unknown;
};

const PASSWORD = 'Mot de passe très solide 1!';

/** Bibliothèques et équipements (F08), droits délégués, historique, isolation. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Équipements (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let runtime: pg.Client;
  let legalIds: string[];
  let owner: Account;
  let employee: Account;
  let outsider: Account;
  let admin: Account;
  let orgId: string;
  let outsiderOrgId: string;
  let lyonId: string;
  let parisId: string;
  let kitchenId: string;
  let storeId: string;
  let outsiderLibraryId: string;
  let fryerTypeId: string;
  let fridgeTypeId: string;
  let valentineId: string;
  let fryer: Equipment;
  let outsiderEquipmentId: string;
  const marker = randomUUID().slice(0, 8);

  const http = () => request(app.getHttpServer());

  async function register(): Promise<Account> {
    const email = `equipment.${randomUUID()}@example.com`;
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email,
        password: PASSWORD,
        first_name: 'Marie',
        last_name: 'Durand',
        accepted_legal_document_ids: legalIds,
      })
      .expect(201);
    const body = res.body as { access_token: string; user: { id: string } };
    return {
      id: body.user.id,
      email,
      auth: { Authorization: `Bearer ${body.access_token}` },
    };
  }

  async function createOrganization(account: Account, name: string) {
    const res = await http()
      .post('/v1/organizations')
      .set(account.auth)
      .send({ type: 'CUSTOMER', legal_name: name })
      .expect(201);
    return (res.body as { id: string }).id;
  }

  async function createEstablishment(
    account: Account,
    organizationId: string,
    city: string,
  ) {
    const res = await http()
      .post(`/v1/organizations/${organizationId}/establishments`)
      .set(account.auth)
      .send({
        name: `Site de ${city}`,
        address_line1: '1 rue du Port',
        postal_code: '69002',
        city,
      })
      .expect(201);
    return (res.body as { id: string }).id;
  }

  async function createLibrary(
    account: Account,
    establishmentId: string,
    name: string,
  ) {
    const res = await http()
      .post(`/v1/establishments/${establishmentId}/libraries`)
      .set(account.auth)
      .send({ name })
      .expect(201);
    return (res.body as { id: string }).id;
  }

  async function typeId(name: string): Promise<string> {
    const res = await http()
      .get('/v1/catalog/equipment-types')
      .query({ q: name, limit: '100' })
      .set(owner.auth)
      .expect(200);
    return (res.body as Page<{ id: string; name: string }>).items.find(
      (type) => type.name === name,
    )!.id;
  }

  async function list(account: Account, query: Record<string, string> = {}) {
    const res = await http()
      .get(`/v1/organizations/${orgId}/equipment`)
      .query({ limit: '100', ...query })
      .set(account.auth)
      .expect(200);
    return res.body as Page<Equipment>;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);
    const url = new URL(process.env.DATABASE_URL ?? '');
    url.searchParams.delete('schema');
    runtime = new pg.Client({ connectionString: url.toString() });
    await runtime.connect();
    const legal = await http().get('/v1/legal-documents/current').expect(200);
    legalIds = (legal.body as { id: string }[]).map((document) => document.id);

    owner = await register();
    employee = await register();
    outsider = await register();
    admin = await register();
    await enrollMfa(http, admin.auth);
    const superAdmin = await prisma.client.role.findUniqueOrThrow({
      where: { code: 'SUPER_ADMIN' },
    });
    await prisma.client.userRole.create({
      data: { userId: admin.id, roleId: superAdmin.id },
    });

    orgId = await createOrganization(owner, `Brasserie ${marker}`);
    lyonId = await createEstablishment(owner, orgId, 'Lyon');
    parisId = await createEstablishment(owner, orgId, 'Paris');
    // L'employé rejoint l'organisation, avec accès au seul site de Lyon
    const invitation = await http()
      .post(`/v1/organizations/${orgId}/invitations`)
      .set(owner.auth)
      .send({ email: employee.email, role: 'CUSTOMER_EMPLOYEE' })
      .expect(201);
    await verifyEmail(app, employee.email);
    await http()
      .post(`/v1/invitations/${(invitation.body as { id: string }).id}/accept`)
      .set(employee.auth)
      .expect(200);
    await http()
      .put(`/v1/establishments/${lyonId}/members`)
      .set(owner.auth)
      .send({ user_ids: [employee.id] })
      .expect(200);

    outsiderOrgId = await createOrganization(outsider, `Concurrent ${marker}`);
    const outsiderSite = await createEstablishment(
      outsider,
      outsiderOrgId,
      'Lille',
    );
    outsiderLibraryId = await createLibrary(outsider, outsiderSite, 'Cuisine');

    fryerTypeId = await typeId('Friteuse');
    fridgeTypeId = await typeId('Armoire réfrigérée');
    const brands = await http()
      .get('/v1/catalog/brands')
      .query({ equipment_type_id: fryerTypeId, q: 'Valentine' })
      .set(owner.auth)
      .expect(200);
    valentineId = (brands.body as Page<{ id: string }>).items[0].id;
  });

  afterAll(async () => {
    await runtime.end();
    await app.close();
  });

  it('crée et liste les bibliothèques d’un site ; seuls les propriétaires en créent', async () => {
    kitchenId = await createLibrary(owner, lyonId, 'Cuisine');
    storeId = await createLibrary(owner, parisId, 'Réserve');
    await http()
      .post(`/v1/establishments/${lyonId}/libraries`)
      .set(owner.auth)
      .send({ name: 'CUISINE' })
      .expect(409);
    await http()
      .post(`/v1/establishments/${lyonId}/libraries`)
      .set(employee.auth)
      .send({ name: 'Bar' })
      .expect(403);
    const libraries = await http()
      .get(`/v1/establishments/${lyonId}/libraries`)
      .set(employee.auth)
      .expect(200);
    expect(libraries.body).toEqual([
      expect.objectContaining({
        id: kitchenId,
        establishment_name: 'Site de Lyon',
        equipment_count: 0,
      }),
    ]);
    // Site non attribué à l'employé : introuvable
    await http()
      .get(`/v1/establishments/${parisId}/libraries`)
      .set(employee.auth)
      .expect(404);
    await http().get(`/v1/libraries/${storeId}`).set(employee.auth).expect(404);
    const all = await http()
      .get(`/v1/organizations/${orgId}/libraries`)
      .set(employee.auth)
      .expect(200);
    expect((all.body as { id: string }[]).map((library) => library.id)).toEqual(
      [kitchenId],
    );
  });

  it('ajoute un équipement du catalogue : Chaud / Froid déduit, date approximative, garantie, problèmes', async () => {
    const res = await http()
      .post(`/v1/libraries/${kitchenId}/equipment`)
      .set(owner.auth)
      .send({
        equipment_type_id: fryerTypeId,
        name: 'Friteuse côté passe',
        brand_id: valentineId,
        model: 'VS40',
        serial_number: `SN-${marker}`,
        purchase_date: '2019-07-14',
        purchase_date_precision: 'YEAR',
        purchase_condition: 'USED',
        warranty_status: 'YES',
        warranty_end_date: '2027-06-30',
        power_kw: 9.5,
        known_issues: 'YES',
        issue_frequency: 'SEVERAL',
        replaced_parts: 'Thermostat',
        location_in_establishment: 'À gauche de la plonge',
      })
      .expect(201);
    fryer = res.body as Equipment;
    expect(fryer).toMatchObject({
      display_name: 'Friteuse côté passe',
      thermal_class: 'HOT',
      equipment_type: {
        id: fryerTypeId,
        name: 'Friteuse',
        category_name: 'Cuisson',
      },
      brand: { id: valentineId, name: 'Valentine' },
      purchase_date: '2019-01-01',
      purchase_date_precision: 'YEAR',
      warranty_status: 'YES',
      warranty_end_date: '2027-06-30',
      warranty_document_missing: true,
      power_kw: 9.5,
      issue_frequency: 'SEVERAL',
      establishment: { id: lyonId },
      library: { id: kitchenId },
      version: 1,
      allowed_actions: ['update', 'move', 'archive', 'add_document'],
    });
  });

  it('garde les informations de la plaque, dans l’ordre, et les remplace en entier', async () => {
    const details = [
      { label: 'Tension', value: '400 V' },
      { label: 'Boiler', value: '5,7 kW' },
    ];
    const send = (method: 'post' | 'patch', path: string, body: object) =>
      http()[method](path).set(owner.auth).send(body);
    const fields = { custom_type_name: 'Fumoir', thermal_class: 'HOT' };
    const path = `/v1/libraries/${kitchenId}/equipment`;
    const created = (
      await send('post', path, { ...fields, plate_details: details }).expect(
        201,
      )
    ).body as Equipment & { plate_details: unknown };
    expect(created.plate_details).toEqual(details);

    const url = `/v1/equipment/${created.id}`;
    const renamed = await send('patch', url, {
      name: 'Fumoir',
      version: 1,
    }).expect(200);
    expect(renamed.body).toMatchObject({ plate_details: details });
    const cleared = await send('patch', url, {
      plate_details: [],
      version: 2,
    }).expect(200);
    expect(cleared.body).toMatchObject({ plate_details: [] });

    for (const plate_details of [
      null,
      'Tension',
      [{ label: 'Tension' }],
      [{ label: ' ', value: '400 V' }],
      [{ label: 'Tension', value: 'x'.repeat(101) }],
      [{ label: 'Tension', value: '400 V', autre: 1 }],
      Array.from({ length: 31 }, () => details[0]),
    ])
      await send('post', path, { ...fields, plate_details }).expect(422);
  });

  it('valide la saisie : type, classe thermique, marque, dates, caractéristiques', async () => {
    const post = (body: object) =>
      http()
        .post(`/v1/libraries/${kitchenId}/equipment`)
        .set(owner.auth)
        .send(body);
    const code = (res: request.Response) => (res.body as { code: string }).code;
    expect(code(await post({}).expect(422))).toBe('equipment_type_required');
    expect(code(await post({ custom_type_name: 'Fumoir' }).expect(422))).toBe(
      'thermal_class_required',
    );
    expect(
      code(
        await post({
          equipment_type_id: fryerTypeId,
          thermal_class: 'COLD',
        }).expect(422),
      ),
    ).toBe('thermal_class_mismatch');
    expect(
      code(
        await post({
          equipment_type_id: fryerTypeId,
          brand_id: randomUUID(),
        }).expect(422),
      ),
    ).toBe('unknown_brand');
    expect(
      code(await post({ equipment_type_id: randomUUID() }).expect(422)),
    ).toBe('unknown_equipment_type');
    expect(
      code(
        await post({
          custom_type_name: 'Fumoir',
          thermal_class: 'HOT',
          attributes: { x: 1 },
        }).expect(422),
      ),
    ).toBe('attributes_without_type');
    expect(
      code(
        await post({
          equipment_type_id: fryerTypeId,
          purchase_date: '2099-01-01',
        }).expect(422),
      ),
    ).toBe('purchase_date_in_future');
    await post({ equipment_type_id: fryerTypeId, power_kw: -2 }).expect(422);

    const custom = await post({
      custom_type_name: 'Fumoir',
      thermal_class: 'HOT',
      custom_brand_name: 'Artisan local',
    }).expect(201);
    expect(custom.body).toMatchObject({
      display_name: 'Fumoir',
      equipment_type: null,
      brand: null,
      custom_brand_name: 'Artisan local',
      warranty_status: 'UNKNOWN',
      warranty_document_missing: false,
    });
  });

  it('valide les caractéristiques propres au type défini par l’administration', async () => {
    const tree = (
      await http().get('/v1/catalog/categories').set(owner.auth).expect(200)
    ).body as { name: string; children: { id: string; name: string }[] }[];
    const cooking = tree
      .find((root) => root.name === 'Chaud')!
      .children.find((child) => child.name === 'Cuisson')!;
    const type = await http()
      .post('/v1/admin/catalog/equipment-types')
      .set(admin.auth)
      .send({ category_id: cooking.id, name: `Friteuse double ${marker}` })
      .expect(201);
    const typeIdWithAttributes = (type.body as { id: string }).id;
    const attribute = await http()
      .post('/v1/admin/catalog/attribute-definitions')
      .set(admin.auth)
      .send({
        code: `tanks_${marker}`,
        label: 'Nombre de cuves',
        value_type: 'NUMBER',
      })
      .expect(201);
    await http()
      .put(
        `/v1/admin/catalog/equipment-types/${typeIdWithAttributes}/attributes`,
      )
      .set(admin.auth)
      .send({
        attributes: [
          {
            attribute_definition_id: (attribute.body as { id: string }).id,
            is_required: true,
          },
        ],
      })
      .expect(200);

    const missing = await http()
      .post(`/v1/libraries/${kitchenId}/equipment`)
      .set(owner.auth)
      .send({ equipment_type_id: typeIdWithAttributes })
      .expect(422);
    expect(missing.body).toMatchObject({
      code: 'invalid_attributes',
      errors: [{ field: `attributes.tanks_${marker}` }],
    });
    const ok = await http()
      .post(`/v1/libraries/${kitchenId}/equipment`)
      .set(owner.auth)
      .send({
        equipment_type_id: typeIdWithAttributes,
        attributes: { [`tanks_${marker}`]: 2 },
      })
      .expect(201);
    expect((ok.body as { attributes: object }).attributes).toEqual({
      [`tanks_${marker}`]: 2,
    });
  });

  it('un employé lit les équipements de ses sites, sans pouvoir les modifier', async () => {
    const page = await list(employee);
    expect(page.items.map((item) => item.id)).toContain(fryer.id);
    expect(page.items.every((item) => item.allowed_actions.length === 0)).toBe(
      true,
    );
    await http()
      .post(`/v1/libraries/${kitchenId}/equipment`)
      .set(employee.auth)
      .send({ equipment_type_id: fryerTypeId })
      .expect(403);
    await http()
      .patch(`/v1/equipment/${fryer.id}`)
      .set(employee.auth)
      .send({ version: fryer.version, name: 'Interdit' })
      .expect(403);
  });

  it('un propriétaire délègue la gestion des équipements à un membre (seulement ce que son rôle donne)', async () => {
    await http()
      .put(`/v1/organizations/${orgId}/members/${employee.id}/permissions`)
      .set(owner.auth)
      .send({ delegated_permissions: ['organization.update'] })
      .expect(422);
    await http()
      .put(`/v1/organizations/${orgId}/members/${owner.id}/permissions`)
      .set(employee.auth)
      .send({ delegated_permissions: ['equipment.manage'] })
      .expect(403);
    const res = await http()
      .put(`/v1/organizations/${orgId}/members/${employee.id}/permissions`)
      .set(owner.auth)
      .send({ delegated_permissions: ['equipment.manage'] })
      .expect(200);
    expect(res.body).toMatchObject({
      role: 'CUSTOMER_EMPLOYEE',
      delegated_permissions: ['equipment.manage'],
      delegable_permissions: ['equipment.manage'],
    });
    expect(
      (res.body as { effective_permissions: string[] }).effective_permissions,
    ).toEqual(expect.arrayContaining(['equipment.read', 'equipment.manage']));
    const mine = await http()
      .get('/v1/me/organizations')
      .set(employee.auth)
      .expect(200);
    const membership = (
      mine.body as Page<{ id: string; permissions: string[] }>
    ).items.find((item) => item.id === orgId);
    expect(membership?.permissions).toContain('equipment.manage');

    // Gestion désormais permise… sur ses seuls sites
    await http()
      .post(`/v1/libraries/${kitchenId}/equipment`)
      .set(employee.auth)
      .send({
        custom_type_name: 'Fumoir',
        thermal_class: 'HOT',
        name: `Ajout délégué ${marker}`,
      })
      .expect(201);
    await http()
      .post(`/v1/libraries/${storeId}/equipment`)
      .set(employee.auth)
      .send({ custom_type_name: 'Fumoir', thermal_class: 'HOT' })
      .expect(404);
    expect(
      (await list(employee, { q: `Ajout délégué ${marker}` })).items[0]
        .allowed_actions,
    ).toContain('update');
  });

  it('ajoute plusieurs appareils identiques en une fois (une fiche par machine)', async () => {
    const res = await http()
      .post(`/v1/libraries/${storeId}/equipment/batch`)
      .set(owner.auth)
      .send({
        common: {
          equipment_type_id: fridgeTypeId,
          custom_brand_name: 'Froid Pro',
          warranty_status: 'NO',
        },
        items: [
          { serial_number: `F1-${marker}` },
          { serial_number: `F2-${marker}`, purchase_date: '2024-03-10' },
          {
            serial_number: `F3-${marker}`,
            warranty_status: 'YES',
            warranty_end_date: '2028-01-01',
          },
        ],
      })
      .expect(201);
    const created = res.body as Equipment[];
    expect(created).toHaveLength(3);
    expect(created.map((item) => item.serial_number)).toEqual([
      `F1-${marker}`,
      `F2-${marker}`,
      `F3-${marker}`,
    ]);
    expect(created.every((item) => item.thermal_class === 'COLD')).toBe(true);
    expect(created[2]).toMatchObject({
      warranty_status: 'YES',
      warranty_end_date: '2028-01-01',
    });
    await http()
      .post(`/v1/libraries/${storeId}/equipment/batch`)
      .set(owner.auth)
      .send({
        common: { equipment_type_id: fridgeTypeId },
        items: [{ serial_number: 'seul' }],
      })
      .expect(422);
  });

  it('modifie une fiche avec contrôle de version et garde l’historique', async () => {
    await http()
      .patch(`/v1/equipment/${fryer.id}`)
      .set(owner.auth)
      .send({ version: fryer.version + 5, name: 'Trop tard' })
      .expect(409);
    const res = await http()
      .patch(`/v1/equipment/${fryer.id}`)
      .set(owner.auth)
      .send({ version: fryer.version, known_issues: 'NO', power_kw: null })
      .expect(200);
    expect(res.body).toMatchObject({
      version: fryer.version + 1,
      known_issues: 'NO',
      issue_frequency: null,
      replaced_parts: null,
      power_kw: null,
    });
    fryer = res.body as Equipment;
    const events = await http()
      .get(`/v1/equipment/${fryer.id}/events`)
      .set(owner.auth)
      .expect(200);
    const items = (
      events.body as Page<{
        event_type: string;
        details: { fields?: string[] };
      }>
    ).items;
    expect(items.map((event) => event.event_type)).toEqual([
      'UPDATED',
      'CREATED',
    ]);
    expect(items[0].details.fields).toEqual(
      expect.arrayContaining([
        'known_issues',
        'issue_frequency',
        'replaced_parts',
        'power_kw',
      ]),
    );
  });

  it('déplace un équipement vers un autre site de l’organisation, tracé et audité', async () => {
    await http()
      .post(`/v1/equipment/${fryer.id}/move`)
      .set(owner.auth)
      .send({ library_id: kitchenId, version: fryer.version })
      .expect(409);
    // L'employé délégué n'a pas accès au site de Paris : destination introuvable pour lui
    await http()
      .post(`/v1/equipment/${fryer.id}/move`)
      .set(employee.auth)
      .send({ library_id: storeId, version: fryer.version })
      .expect(404);
    await http()
      .post(`/v1/equipment/${fryer.id}/move`)
      .set(owner.auth)
      .send({ library_id: outsiderLibraryId, version: fryer.version })
      .expect(404);
    const res = await http()
      .post(`/v1/equipment/${fryer.id}/move`)
      .set(owner.auth)
      .send({ library_id: storeId, version: fryer.version })
      .expect(200);
    expect(res.body).toMatchObject({
      establishment: { id: parisId, name: 'Site de Paris' },
      library: { id: storeId, name: 'Réserve' },
    });
    fryer = res.body as Equipment;
    // Désormais hors des sites de l'employé
    await http()
      .get(`/v1/equipment/${fryer.id}`)
      .set(employee.auth)
      .expect(404);

    const events = await http()
      .get(`/v1/equipment/${fryer.id}/events`)
      .set(owner.auth)
      .expect(200);
    expect(
      (events.body as Page<{ event_type: string; details: unknown }>).items[0],
    ).toMatchObject({
      event_type: 'MOVED',
      details: {
        from: { library_id: kitchenId, establishment_name: 'Site de Lyon' },
        to: { library_id: storeId, establishment_name: 'Site de Paris' },
      },
    });
    const audit = await http()
      .get('/v1/admin/audit-logs')
      .query({ action: 'equipment.moved', resource_id: fryer.id })
      .set(admin.auth)
      .expect(200);
    expect(audit.body).toMatchObject({
      total: 1,
      items: [{ actor_user_id: owner.id, organization_id: orgId }],
    });
  });

  it('archive et restaure ; un équipement archivé ne se modifie pas et sort des listes', async () => {
    const archived = await http()
      .post(`/v1/equipment/${fryer.id}/archive`)
      .set(owner.auth)
      .expect(200);
    expect(archived.body).toMatchObject({ allowed_actions: ['restore'] });
    expect((archived.body as Equipment).archived_at).not.toBeNull();
    await http()
      .post(`/v1/equipment/${fryer.id}/archive`)
      .set(owner.auth)
      .expect(409);
    await http()
      .patch(`/v1/equipment/${fryer.id}`)
      .set(owner.auth)
      .send({ version: (archived.body as Equipment).version, name: 'Non' })
      .expect(409);
    expect((await list(owner, { q: `SN-${marker}` })).total).toBe(0);
    expect(
      (await list(owner, { q: `SN-${marker}`, include_archived: 'true' }))
        .total,
    ).toBe(1);
    const restored = await http()
      .post(`/v1/equipment/${fryer.id}/restore`)
      .set(owner.auth)
      .expect(200);
    expect((restored.body as Equipment).archived_at).toBeNull();
    fryer = restored.body as Equipment;
  });

  it('recherche par Chaud / Froid, catégorie, site, marque et texte', async () => {
    const tree = (
      await http().get('/v1/catalog/categories').set(owner.auth).expect(200)
    ).body as { id: string; name: string }[];
    const cold = tree.find((root) => root.name === 'Froid')!;
    const fridges = await list(owner, { category_id: cold.id, q: marker });
    expect(fridges.total).toBe(3);
    expect(
      (await list(owner, { thermal_class: 'COLD', establishment_id: lyonId }))
        .total,
    ).toBe(0);
    expect(
      (await list(owner, { brand_id: valentineId, q: marker })).items.map(
        (item) => item.id,
      ),
    ).toEqual([fryer.id]);
    expect(
      (await list(owner, { q: 'valentine' })).items.map((item) => item.id),
    ).toContain(fryer.id);
    expect((await list(owner, { library_id: storeId })).total).toBe(4);
  });

  it('trie par nombre de demandes d’intervention, sinon du plus récent au plus ancien', async () => {
    const recent = await list(owner, { library_id: storeId });
    const oldest = recent.items.at(-1)!;
    expect(recent.items[0].id).not.toBe(oldest.id);
    // Insertion directe : ces sites sont hors des départements desservis
    const ownerUrl = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
    ownerUrl.searchParams.delete('schema');
    const db = new pg.Client({ connectionString: ownerUrl.toString() });
    await db.connect();
    try {
      await db.query(
        `INSERT INTO app.service_requests
           (organization_id, establishment_id, equipment_id, urgency, description, created_by)
         VALUES ($1, $2, $3, 'NORMAL', 'Ne refroidit plus', $4)`,
        [orgId, oldest.establishment.id, oldest.id, owner.id],
      );
    } finally {
      await db.end();
    }
    const active = await list(owner, {
      library_id: storeId,
      sort: 'MOST_REQUESTED',
    });
    expect(active.total).toBe(recent.total);
    expect(active.items.map((item) => item.id)).toEqual([
      oldest.id,
      ...recent.items.slice(0, -1).map((item) => item.id),
    ]);
    await http()
      .get(`/v1/organizations/${orgId}/equipment?sort=AUTRE`)
      .set(owner.auth)
      .expect(422);
  });

  it('isole les organisations : rien n’est visible ni modifiable depuis une autre organisation', async () => {
    const outsiderEquipment = await http()
      .post(`/v1/libraries/${outsiderLibraryId}/equipment`)
      .set(outsider.auth)
      .send({ custom_type_name: 'Four', thermal_class: 'HOT' })
      .expect(201);
    outsiderEquipmentId = (outsiderEquipment.body as Equipment).id;

    await http()
      .get(`/v1/equipment/${fryer.id}`)
      .set(outsider.auth)
      .expect(404);
    await http()
      .get(`/v1/equipment/${fryer.id}/events`)
      .set(outsider.auth)
      .expect(404);
    await http()
      .patch(`/v1/equipment/${fryer.id}`)
      .set(outsider.auth)
      .send({ version: fryer.version, name: 'Piraté' })
      .expect(404);
    await http()
      .post(`/v1/equipment/${fryer.id}/archive`)
      .set(outsider.auth)
      .expect(404);
    await http()
      .get(`/v1/organizations/${orgId}/equipment`)
      .set(outsider.auth)
      .expect(404);
    await http()
      .get(`/v1/libraries/${kitchenId}`)
      .set(outsider.auth)
      .expect(404);
    await http()
      .post(`/v1/libraries/${kitchenId}/equipment`)
      .set(outsider.auth)
      .send({ custom_type_name: 'Four', thermal_class: 'HOT' })
      .expect(404);
    // Déplacer son propre équipement chez un autre : destination introuvable
    await http()
      .post(`/v1/equipment/${outsiderEquipmentId}/move`)
      .set(outsider.auth)
      .send({ library_id: kitchenId, version: 1 })
      .expect(404);
    await http()
      .get(`/v1/equipment/${outsiderEquipmentId}`)
      .set(owner.auth)
      .expect(404);

    // En base, avec le rôle de l'API (RLS) : aucune ligne de l'autre organisation
    await runtime.query('BEGIN');
    try {
      await runtime.query("SELECT set_config('app.user_id', $1, true)", [
        outsider.id,
      ]);
      const rows = await runtime.query<{ count: string }>(
        'SELECT count(*) FROM app.equipment WHERE organization_id = $1',
        [orgId],
      );
      expect(rows.rows[0].count).toBe('0');
      const libraries = await runtime.query<{ count: string }>(
        'SELECT count(*) FROM app.libraries WHERE organization_id = $1',
        [orgId],
      );
      expect(libraries.rows[0].count).toBe('0');
    } finally {
      await runtime.query('ROLLBACK');
    }
  });

  it('les droits délégués tombent quand le membre est retiré', async () => {
    await http()
      .post(`/v1/organizations/${orgId}/members/${employee.id}/revoke`)
      .set(owner.auth)
      .expect(204);
    const owners = new pg.Client({
      connectionString: process.env.E2E_OWNER_DATABASE_URL?.replace(
        '?schema=app',
        '',
      ),
    });
    await owners.connect();
    try {
      const active = await owners.query<{ count: string }>(
        `SELECT count(*) FROM app.organization_member_permissions omp
         JOIN app.organization_memberships m ON m.id = omp.membership_id
         WHERE m.user_id = $1 AND omp.revoked_at IS NULL`,
        [employee.id],
      );
      expect(active.rows[0].count).toBe('0');
    } finally {
      await owners.end();
    }
  });
});
