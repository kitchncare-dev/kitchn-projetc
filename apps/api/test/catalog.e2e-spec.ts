import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { enrollMfa } from './mfa-helper.js';

type Auth = { Authorization: string };
type Tree = {
  id: string;
  name: string;
  thermal_class: string;
  children: Tree[];
};

/** Catalogue de référence Chaud / Froid (F07). Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Catalogue (e2e)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let admin: Auth;
  let member: Auth;
  let hotId: string;
  let coldId: string;
  let subCategoryId: string;
  let powerId: string;
  let fluidId: string;
  let typeId: string;
  const marker = randomUUID().slice(0, 8);

  const http = () => request(app.getHttpServer());

  async function register(
    withMfa: boolean,
  ): Promise<{ id: string; auth: Auth }> {
    const legal = await http().get('/v1/legal-documents/current').expect(200);
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email: `catalog.${randomUUID()}@example.com`,
        password: 'Mot de passe très solide 1!',
        first_name: 'Marie',
        last_name: 'Durand',
        accepted_legal_document_ids: (legal.body as { id: string }[]).map(
          (document) => document.id,
        ),
      })
      .expect(201);
    const body = res.body as { access_token: string; user: { id: string } };
    const auth = { Authorization: `Bearer ${body.access_token}` };
    if (withMfa) await enrollMfa(http, auth);
    return { id: body.user.id, auth };
  }

  async function publicTree(): Promise<Tree[]> {
    return (await http().get('/v1/catalog/categories').set(member).expect(200))
      .body as Tree[];
  }

  async function publicTypes(query: Record<string, string>) {
    const res = await http()
      .get('/v1/catalog/equipment-types')
      .query(query)
      .set(member)
      .expect(200);
    return res.body as { items: { id: string }[]; total: number };
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    prisma = app.get(PrismaService);

    const adminAccount = await register(true);
    admin = adminAccount.auth;
    member = (await register(false)).auth;
    const superAdmin = await prisma.client.role.findUniqueOrThrow({
      where: { code: 'SUPER_ADMIN' },
    });
    await prisma.client.userRole.create({
      data: { userId: adminAccount.id, roleId: superAdmin.id },
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('expose les racines Chaud et Froid à tout utilisateur connecté', async () => {
    await http().get('/v1/catalog/categories').expect(401);
    const tree = await publicTree();
    const hot = tree.find((category) => category.name === 'Chaud');
    const cold = tree.find((category) => category.name === 'Froid');
    expect(hot?.thermal_class).toBe('HOT');
    expect(cold?.thermal_class).toBe('COLD');
    hotId = hot!.id;
    coldId = cold!.id;
  });

  it('réserve la gestion à admin:catalog.manage', async () => {
    await http().get('/v1/admin/catalog/categories').set(member).expect(403);
    await http()
      .post('/v1/admin/catalog/categories')
      .set(member)
      .send({ parent_id: coldId, name: 'Interdit' })
      .expect(403);
    await http().get('/v1/admin/catalog/categories').set(admin).expect(200);
  });

  it('crée une sous-catégorie qui hérite de la classe thermique ; racines verrouillées', async () => {
    const res = await http()
      .post('/v1/admin/catalog/categories')
      .set(admin)
      .send({
        parent_id: coldId,
        name: `Chambres froides ${marker}`,
        position: 2,
      })
      .expect(201);
    subCategoryId = (res.body as { id: string }).id;
    expect(res.body).toMatchObject({
      parent_id: coldId,
      thermal_class: 'COLD',
      is_active: true,
    });
    await http()
      .post('/v1/admin/catalog/categories')
      .set(admin)
      .send({ parent_id: coldId, name: `CHAMBRES FROIDES ${marker}` })
      .expect(409);
    await http()
      .patch(`/v1/admin/catalog/categories/${coldId}`)
      .set(admin)
      .send({ name: 'Glacé' })
      .expect(409);
    await http()
      .post('/v1/admin/catalog/categories')
      .set(admin)
      .send({ parent_id: randomUUID(), name: 'Orpheline' })
      .expect(404);
    await http()
      .post('/v1/admin/catalog/categories')
      .set(admin)
      .send({ parent_id: coldId, name: 'Avec classe', thermal_class: 'HOT' })
      .expect(422);
  });

  it('gère les caractéristiques : forme cohérente avec le type de valeur, code unique et figé', async () => {
    const power = await http()
      .post('/v1/admin/catalog/attribute-definitions')
      .set(admin)
      .send({
        code: `power_${marker}`,
        label: 'Puissance',
        value_type: 'NUMBER',
        unit: 'kW',
      })
      .expect(201);
    powerId = (power.body as { id: string }).id;
    const fluid = await http()
      .post('/v1/admin/catalog/attribute-definitions')
      .set(admin)
      .send({
        code: `fluid_${marker}`,
        label: 'Fluide',
        value_type: 'ENUM',
        allowed_values: ['R290', 'R404A'],
      })
      .expect(201);
    fluidId = (fluid.body as { id: string }).id;

    await http()
      .post('/v1/admin/catalog/attribute-definitions')
      .set(admin)
      .send({
        code: `enum_${marker}`,
        label: 'Sans valeurs',
        value_type: 'ENUM',
      })
      .expect(422);
    await http()
      .post('/v1/admin/catalog/attribute-definitions')
      .set(admin)
      .send({
        code: `text_${marker}`,
        label: 'Texte',
        value_type: 'TEXT',
        unit: 'kg',
      })
      .expect(422);
    await http()
      .post('/v1/admin/catalog/attribute-definitions')
      .set(admin)
      .send({ code: `power_${marker}`, label: 'Doublon', value_type: 'NUMBER' })
      .expect(409);
    await http()
      .patch(`/v1/admin/catalog/attribute-definitions/${powerId}`)
      .set(admin)
      .send({ code: 'autre_code' })
      .expect(422);
    const updated = await http()
      .patch(`/v1/admin/catalog/attribute-definitions/${fluidId}`)
      .set(admin)
      .send({
        label: 'Fluide frigorigène',
        allowed_values: ['R290', 'R404A', 'R744'],
      })
      .expect(200);
    expect(updated.body).toMatchObject({
      label: 'Fluide frigorigène',
      allowed_values: ['R290', 'R404A', 'R744'],
    });
  });

  it('crée un type, définit ses caractéristiques ordonnées et les expose', async () => {
    const created = await http()
      .post('/v1/admin/catalog/equipment-types')
      .set(admin)
      .send({
        category_id: subCategoryId,
        name: `Chambre froide positive ${marker}`,
      })
      .expect(201);
    typeId = (created.body as { id: string }).id;
    expect(created.body).toMatchObject({
      thermal_class: 'COLD',
      is_active: true,
    });

    await http()
      .put(`/v1/admin/catalog/equipment-types/${typeId}/attributes`)
      .set(admin)
      .send({
        attributes: [
          { attribute_definition_id: fluidId, is_required: false },
          { attribute_definition_id: powerId, is_required: true },
        ],
      })
      .expect(200);
    // Retrait d'une caractéristique, puis remise : pas de suppression en base
    await http()
      .put(`/v1/admin/catalog/equipment-types/${typeId}/attributes`)
      .set(admin)
      .send({
        attributes: [{ attribute_definition_id: powerId, is_required: true }],
      })
      .expect(200);
    const detail = await http()
      .put(`/v1/admin/catalog/equipment-types/${typeId}/attributes`)
      .set(admin)
      .send({
        attributes: [
          { attribute_definition_id: powerId, is_required: true },
          { attribute_definition_id: fluidId, is_required: false },
        ],
      })
      .expect(200);
    expect(detail.body).toMatchObject({
      category_path: [{ id: coldId, name: 'Froid' }, { id: subCategoryId }],
      attributes: [
        { id: powerId, unit: 'kW', is_required: true, position: 0 },
        { id: fluidId, value_type: 'ENUM', is_required: false, position: 1 },
      ],
    });
    await http()
      .put(`/v1/admin/catalog/equipment-types/${typeId}/attributes`)
      .set(admin)
      .send({
        attributes: [
          { attribute_definition_id: powerId, is_required: true },
          { attribute_definition_id: powerId, is_required: false },
        ],
      })
      .expect(422);

    const publicDetail = await http()
      .get(`/v1/catalog/equipment-types/${typeId}`)
      .set(member)
      .expect(200);
    expect(
      (publicDetail.body as { attributes: unknown[] }).attributes,
    ).toHaveLength(2);
  });

  it('filtre les types par catégorie (sous-catégories comprises), classe thermique et nom', async () => {
    expect(
      (await publicTypes({ category_id: coldId, q: marker })).items,
    ).toEqual([expect.objectContaining({ id: typeId })]);
    expect((await publicTypes({ thermal_class: 'HOT', q: marker })).total).toBe(
      0,
    );
    expect((await publicTypes({ q: `positive ${marker}` })).total).toBe(1);
    await http()
      .get('/v1/catalog/equipment-types')
      .query({ category_id: randomUUID() })
      .set(member)
      .expect(404);
  });

  it('refuse de déplacer un type vers une autre classe thermique', async () => {
    const hotSub = await http()
      .post('/v1/admin/catalog/categories')
      .set(admin)
      .send({ parent_id: hotId, name: `Fours ${marker}` })
      .expect(201);
    await http()
      .patch(`/v1/admin/catalog/equipment-types/${typeId}`)
      .set(admin)
      .send({ category_id: (hotSub.body as { id: string }).id })
      .expect(409)
      .expect((res) =>
        expect((res.body as { code: string }).code).toBe(
          'thermal_class_mismatch',
        ),
      );
  });

  it('une catégorie désactivée disparaît du catalogue avec ses types, qui restent lisibles', async () => {
    await http()
      .patch(`/v1/admin/catalog/categories/${subCategoryId}`)
      .set(admin)
      .send({ is_active: false })
      .expect(200);
    const cold = (await publicTree()).find(
      (category) => category.id === coldId,
    );
    expect(cold?.children.some((child) => child.id === subCategoryId)).toBe(
      false,
    );
    expect((await publicTypes({ q: marker })).total).toBe(0);
    await http()
      .get(`/v1/catalog/equipment-types/${typeId}`)
      .set(member)
      .expect(200);

    const adminTypes = await http()
      .get('/v1/admin/catalog/equipment-types')
      .query({ q: marker, is_active: 'true' })
      .set(admin)
      .expect(200);
    expect((adminTypes.body as { total: number }).total).toBe(1);
    await http()
      .post('/v1/admin/catalog/equipment-types')
      .set(admin)
      .send({ category_id: subCategoryId, name: 'Impossible' })
      .expect(409);
  });

  it('audite les changements du catalogue', async () => {
    const res = await http()
      .get('/v1/admin/audit-logs')
      .query({ resource_type: 'equipment_type', resource_id: typeId })
      .set(admin)
      .expect(200);
    const actions = (res.body as { items: { action: string }[] }).items.map(
      (item) => item.action,
    );
    expect(actions).toContain('equipment_type.created');
    expect(
      actions.filter(
        (action) => action === 'equipment_type.attributes_updated',
      ),
    ).toHaveLength(3);
  });

  it('en base : une sous-catégorie ne change ni de parent ni de classe thermique', async () => {
    await expect(
      prisma.client.equipmentCategory.update({
        where: { id: subCategoryId },
        data: { parentId: hotId },
      }),
    ).rejects.toThrow();
    await expect(
      prisma.client.equipmentCategory.update({
        where: { id: subCategoryId },
        data: { thermalClass: 'HOT' },
      }),
    ).rejects.toThrow();
  });
});
