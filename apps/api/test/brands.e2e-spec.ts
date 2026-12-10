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
type Page<T> = { items: T[]; total: number };
type Brand = { id: string; name: string; is_active: boolean };

/** Marques d'équipements (F08) et catalogue de départ. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Marques (e2e)', () => {
  let app: INestApplication<App>;
  let admin: Auth;
  let member: Auth;
  let fryerId: string;
  let dishwasherId: string;
  let brandId: string;
  const marker = randomUUID().slice(0, 8);

  const http = () => request(app.getHttpServer());

  async function register(): Promise<{ id: string; auth: Auth }> {
    const legal = await http().get('/v1/legal-documents/current').expect(200);
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email: `brands.${randomUUID()}@example.com`,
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
    await enrollMfa(http, auth);
    return { id: body.user.id, auth };
  }

  async function suggestions(query: Record<string, string>) {
    const res = await http()
      .get('/v1/catalog/brands')
      .query({ limit: '100', ...query })
      .set(member)
      .expect(200);
    return res.body as Page<Brand>;
  }

  async function typeId(name: string): Promise<string> {
    const res = await http()
      .get('/v1/catalog/equipment-types')
      .query({ q: name, limit: '100' })
      .set(member)
      .expect(200);
    const found = (res.body as Page<{ id: string; name: string }>).items.find(
      (type) => type.name === name,
    );
    expect(found).toBeDefined();
    return found!.id;
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const prisma = app.get(PrismaService);
    const adminAccount = await register();
    admin = adminAccount.auth;
    member = (await register()).auth;
    const superAdmin = await prisma.client.role.findUniqueOrThrow({
      where: { code: 'SUPER_ADMIN' },
    });
    await prisma.client.userRole.create({
      data: { userId: adminAccount.id, roleId: superAdmin.id },
    });
    fryerId = await typeId('Friteuse');
    dishwasherId = await typeId('Lave-vaisselle frontal');
  });

  afterAll(async () => {
    await app.close();
  });

  it('propose le catalogue de départ et les marques courantes, filtrées par type de produit', async () => {
    const tree = (
      await http().get('/v1/catalog/categories').set(member).expect(200)
    ).body as { name: string; children: { name: string }[] }[];
    const hot = tree.find((category) => category.name === 'Chaud');
    expect(hot?.children.map((child) => child.name)).toEqual(
      expect.arrayContaining(['Cuisson', 'Laverie']),
    );

    expect((await suggestions({})).total).toBeGreaterThanOrEqual(70);
    const forFryers = (
      await suggestions({ equipment_type_id: fryerId })
    ).items.map((brand) => brand.name);
    expect(forFryers).toEqual(expect.arrayContaining(['Valentine', 'Pitco']));
    expect(forFryers).not.toContain('Winterhalter');
    expect(
      (await suggestions({ q: 'winter' })).items.map((brand) => brand.name),
    ).toContain('Winterhalter');
  });

  it('réserve la gestion des marques à admin:catalog.manage', async () => {
    await http().get('/v1/admin/catalog/brands').set(member).expect(403);
    await http()
      .post('/v1/admin/catalog/brands')
      .set(member)
      .send({ name: 'Interdite' })
      .expect(403);
  });

  it('ajoute une marque, l’associe à des types de produits, la désactive', async () => {
    const created = await http()
      .post('/v1/admin/catalog/brands')
      .set(admin)
      .send({ name: `Marque ${marker}` })
      .expect(201);
    brandId = (created.body as Brand).id;
    await http()
      .post('/v1/admin/catalog/brands')
      .set(admin)
      .send({ name: `MARQUE ${marker}` })
      .expect(409);

    const linked = await http()
      .put(`/v1/admin/catalog/brands/${brandId}/equipment-types`)
      .set(admin)
      .send({ equipment_type_ids: [fryerId, dishwasherId] })
      .expect(200);
    expect(
      (
        linked.body as { equipment_types: { name: string }[] }
      ).equipment_types.map((type) => type.name),
    ).toEqual(['Friteuse', 'Lave-vaisselle frontal']);
    await http()
      .put(`/v1/admin/catalog/brands/${brandId}/equipment-types`)
      .set(admin)
      .send({ equipment_type_ids: [fryerId] })
      .expect(200);
    expect(
      (await suggestions({ equipment_type_id: dishwasherId, q: marker })).total,
    ).toBe(0);
    expect(
      (await suggestions({ equipment_type_id: fryerId, q: marker })).total,
    ).toBe(1);
    await http()
      .put(`/v1/admin/catalog/brands/${brandId}/equipment-types`)
      .set(admin)
      .send({ equipment_type_ids: [randomUUID()] })
      .expect(404);

    await http()
      .patch(`/v1/admin/catalog/brands/${brandId}`)
      .set(admin)
      .send({ is_active: false })
      .expect(200);
    expect((await suggestions({ q: marker })).total).toBe(0);
    const adminList = await http()
      .get('/v1/admin/catalog/brands')
      .query({ q: marker, is_active: 'false' })
      .set(admin)
      .expect(200);
    expect((adminList.body as Page<Brand>).total).toBe(1);

    const audit = await http()
      .get('/v1/admin/audit-logs')
      .query({ resource_type: 'equipment_brand', resource_id: brandId })
      .set(admin)
      .expect(200);
    expect(
      (audit.body as Page<{ action: string }>).items.map((item) => item.action),
    ).toEqual(
      expect.arrayContaining([
        'equipment_brand.created',
        'equipment_brand.equipment_types_updated',
        'equipment_brand.updated',
      ]),
    );
  });
});
