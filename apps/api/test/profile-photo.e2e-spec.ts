import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { OTHER_PNG, PNG } from './photo-helper.js';

type Auth = { Authorization: string };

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

/** Photo de profil du compte (restaurateurs, F02). Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Photo de profil (e2e)', () => {
  let app: INestApplication<App>;
  let legalIds: string[];

  const http = () => request(app.getHttpServer());
  const code = (res: request.Response) => (res.body as { code: string }).code;
  const hasPhoto = async (auth: Auth) =>
    (
      (await http().get('/v1/me').set(auth).expect(200)).body as {
        has_photo: boolean;
      }
    ).has_photo;
  const link = async (auth: Auth) =>
    (
      (await http().get('/v1/me/photo').set(auth).expect(200)).body as {
        url: string;
      }
    ).url;

  async function register(): Promise<Auth> {
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email: `photo.${randomUUID()}@example.com`,
        password: 'Mot de passe très solide 1!',
        first_name: 'Marie',
        last_name: 'Durand',
        accepted_legal_document_ids: legalIds,
      })
      .expect(201);
    return {
      Authorization: `Bearer ${(res.body as { access_token: string }).access_token}`,
    };
  }

  const createOrganization = (auth: Auth) =>
    http()
      .post('/v1/organizations')
      .set(auth)
      .send({ type: 'CUSTOMER', legal_name: 'Groupe Photo' })
      .expect(201);

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    const res = await http().get('/v1/legal-documents/current').expect(200);
    legalIds = (res.body as { id: string }[]).map((document) => document.id);
  });

  afterAll(async () => {
    await app.close();
  });

  it('exige une session et une organisation', async () => {
    await http().get('/v1/me/photo').expect(401);
    const auth = await register();
    const res = await http()
      .put('/v1/me/photo')
      .set(auth)
      .attach('file', PNG, { filename: 'moi.png' })
      .expect(409);
    expect(code(res)).toBe('organization_required');
  });

  it('dépose, remplace et retire sa photo ; personne d’autre ne la voit', async () => {
    const auth = await register();
    await createOrganization(auth);
    expect(await hasPhoto(auth)).toBe(false);
    expect(code(await http().get('/v1/me/photo').set(auth).expect(404))).toBe(
      'photo_not_found',
    );

    const refused = await http()
      .put('/v1/me/photo')
      .set(auth)
      .attach('file', Buffer.from('%PDF-1.7\n'), { filename: 'moi.pdf' })
      .expect(422);
    expect(code(refused)).toBe('unsupported_file_type');
    expect(code(await http().put('/v1/me/photo').set(auth).expect(422))).toBe(
      'file_required',
    );

    await http()
      .put('/v1/me/photo')
      .set(auth)
      .attach('file', PNG, { filename: 'moi.png' })
      .expect(204);
    expect(await hasPhoto(auth)).toBe(true);
    const first = await link(auth);
    await http()
      .put('/v1/me/photo')
      .set(auth)
      .attach('file', OTHER_PNG, { filename: 'moi.png' })
      .expect(204);
    expect(await link(auth)).not.toBe(first);

    const other = await register();
    await createOrganization(other);
    expect(await hasPhoto(other)).toBe(false);
    await http().get('/v1/me/photo').set(other).expect(404);

    await http().delete('/v1/me/photo').set(auth).expect(204);
    expect(await hasPhoto(auth)).toBe(false);
    await http().get('/v1/me/photo').set(auth).expect(404);
    // Sans photo : sans effet
    await http().delete('/v1/me/photo').set(auth).expect(204);
  });

  it('technicien : sa photo vient de son dossier, avant celle du compte', async () => {
    const auth = await register();
    await createOrganization(auth);
    await http()
      .put('/v1/me/photo')
      .set(auth)
      .attach('file', PNG, { filename: 'moi.png' })
      .expect(204);
    const account = await link(auth);
    await http()
      .post('/v1/me/technician-profile')
      .set(auth)
      .send({
        legal_name: 'Durand Froid',
        siret: randomSiret(),
        address_line1: '4 rue des Artisans',
        postal_code: '78150',
        city: 'Le Chesnay',
      })
      .expect(201);
    const refused = await http()
      .put('/v1/me/photo')
      .set(auth)
      .attach('file', OTHER_PNG, { filename: 'moi.png' })
      .expect(409);
    expect(code(refused)).toBe('technician_photo_expected');
    await http()
      .put('/v1/me/technician-profile/photo')
      .set(auth)
      .attach('file', OTHER_PNG, { filename: 'moi.png' })
      .expect(200);
    expect(await link(auth)).not.toBe(account);
    expect(await hasPhoto(auth)).toBe(true);
  });
});
