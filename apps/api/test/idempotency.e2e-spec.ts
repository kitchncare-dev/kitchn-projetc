import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { requestFingerprint } from '../src/core/idempotency/idempotency.js';
import { runtimeDatabaseUrl } from './runtime-url.js';

type Auth = { Authorization: string };
type Account = { id: string; auth: Auth };

const PNG = Buffer.concat([
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
  Buffer.from('photo de la panne'),
]);
const OTHER_PNG = Buffer.concat([PNG, Buffer.from(' (autre angle)')]);

const code = (res: request.Response) => (res.body as { code: string }).code;
const idOf = (res: request.Response) => (res.body as { id: string }).id;

/** En-tête Idempotency-Key (docs/architecture/api.md) sur une vraie base, API soumise à la RLS. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Idempotence (e2e)', () => {
  let app: INestApplication<App>;
  let owner: pg.Client;
  let runtime: pg.Client;
  let legalIds: string[];
  let alice: Account;
  let bob: Account;
  let aliceSite: string;
  let aliceLibrary: string;
  let bobSite: string;
  let bobLibrary: string;

  const http = () => request(app.getHttpServer());

  async function register(): Promise<Account> {
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email: `idempotency.${randomUUID()}@example.com`,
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

  /** Organisation cliente, un établissement et sa bibliothèque : renvoie [établissement, bibliothèque]. */
  async function site(account: Account): Promise<[string, string]> {
    const org = await http()
      .post('/v1/organizations')
      .set(account.auth)
      .send({ type: 'CUSTOMER', legal_name: 'Brasserie idempotente' })
      .expect(201);
    const establishment = await http()
      .post(`/v1/organizations/${idOf(org)}/establishments`)
      .set(account.auth)
      .send({
        name: 'Site de Paris',
        address_line1: '3 rue des Halles',
        postal_code: '75001',
        city: 'Paris',
      })
      .expect(201);
    const library = await http()
      .post(`/v1/establishments/${idOf(establishment)}/libraries`)
      .set(account.auth)
      .send({ name: 'Cuisine' })
      .expect(201);
    return [idOf(establishment), idOf(library)];
  }

  /** Nouvel équipement (une seule demande ouverte par équipement : un équipement neuf par cas). */
  async function newOven(account: Account, libraryId: string) {
    const oven = await http()
      .post(`/v1/libraries/${libraryId}/equipment`)
      .set(account.auth)
      .send({ custom_type_name: 'Four mixte', thermal_class: 'HOT' })
      .expect(201);
    return idOf(oven);
  }

  const createDraft = (
    account: Account,
    establishmentId: string,
    key: string | undefined,
    body: Record<string, unknown>,
  ) => {
    const req = http()
      .post(`/v1/establishments/${establishmentId}/service-requests`)
      .set(account.auth);
    if (key !== undefined) req.set('Idempotency-Key', key);
    return req.send(body);
  };

  const draftCount = async (equipmentId: string) =>
    Number(
      (
        await owner.query<{ n: string }>(
          'SELECT count(*) AS n FROM app.service_requests WHERE equipment_id = $1',
          [equipmentId],
        )
      ).rows[0].n,
    );

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    // Propriétaire (non soumis à la RLS) pour compter et préparer les lignes ; rôle de l'API pour vérifier la RLS
    const ownerUrl = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
    ownerUrl.searchParams.delete('schema');
    owner = new pg.Client({ connectionString: ownerUrl.toString() });
    await owner.connect();
    runtime = new pg.Client({
      connectionString: runtimeDatabaseUrl(ownerUrl.toString()),
    });
    await runtime.connect();
    const legal = await http().get('/v1/legal-documents/current').expect(200);
    legalIds = (legal.body as { id: string }[]).map((document) => document.id);

    alice = await register();
    bob = await register();
    [aliceSite, aliceLibrary] = await site(alice);
    [bobSite, bobLibrary] = await site(bob);
  });

  afterAll(async () => {
    await runtime.end();
    await owner.end();
    await app.close();
  });

  it('sans en-tête, chaque requête a son effet', async () => {
    const count = async () =>
      Number(
        (
          await owner.query<{ n: string }>(
            'SELECT count(*) AS n FROM app.equipment WHERE library_id = $1',
            [aliceLibrary],
          )
        ).rows[0].n,
      );
    const before = await count();
    await newOven(alice, aliceLibrary);
    await newOven(alice, aliceLibrary);
    expect(await count()).toBe(before + 2);
  });

  it('même clé sur la création d’équipement : un seul équipement', async () => {
    const key = randomUUID();
    const add = () =>
      http()
        .post(`/v1/libraries/${aliceLibrary}/equipment`)
        .set(alice.auth)
        .set('Idempotency-Key', key)
        .send({ custom_type_name: 'Saladette', thermal_class: 'COLD' })
        .expect(201);
    const first = await add();
    const second = await add();
    expect(idOf(second)).toBe(idOf(first));
    expect(second.headers['idempotent-replayed']).toBe('true');
  });

  it('même clé et même requête : réponse rejouée, une seule demande créée', async () => {
    const key = randomUUID();
    const aliceOven = await newOven(alice, aliceLibrary);
    const body = {
      urgency: 'NORMAL',
      equipment_id: aliceOven,
      description: 'Le four ne chauffe plus',
    };
    const before = await draftCount(aliceOven);
    const first = await createDraft(alice, aliceSite, key, body).expect(201);
    expect(first.headers['idempotent-replayed']).toBeUndefined();
    // Même corps, clés dans un autre ordre : même requête
    const second = await createDraft(alice, aliceSite, key, {
      description: 'Le four ne chauffe plus',
      equipment_id: aliceOven,
      urgency: 'NORMAL',
    }).expect(201);
    expect(second.headers['idempotent-replayed']).toBe('true');
    expect(second.body).toEqual(first.body);
    expect(await draftCount(aliceOven)).toBe(before + 1);
  });

  it('même clé, autre corps ou autre route : 422 sans effet', async () => {
    const key = randomUUID();
    const aliceOven = await newOven(alice, aliceLibrary);
    await createDraft(alice, aliceSite, key, {
      equipment_id: aliceOven,
      urgency: 'NORMAL',
      description: 'Première',
    }).expect(201);
    const before = await draftCount(aliceOven);
    const otherBody = await createDraft(alice, aliceSite, key, {
      equipment_id: aliceOven,
      urgency: 'NORMAL',
      description: 'Autre description',
    }).expect(422);
    expect(code(otherBody)).toBe('idempotency_key_reused');
    const otherRoute = await http()
      .post(`/v1/establishments/${aliceSite}/libraries`)
      .set(alice.auth)
      .set('Idempotency-Key', key)
      .send({ name: 'Bar' })
      .expect(422);
    expect(code(otherRoute)).toBe('idempotency_key_reused');
    expect(await draftCount(aliceOven)).toBe(before);
  });

  it('refuse une clé mal formée', async () => {
    const aliceOven = await newOven(alice, aliceLibrary);
    const res = await createDraft(alice, aliceSite, 'clé avec espaces', {
      equipment_id: aliceOven,
      urgency: 'NORMAL',
      description: 'Clé invalide',
    }).expect(422);
    expect(code(res)).toBe('invalid_idempotency_key');
  });

  it('une requête en échec libère la clé : nouvelle tentative, puis requête corrigée', async () => {
    const key = randomUUID();
    const aliceOven = await newOven(alice, aliceLibrary);
    const bobOven = await newOven(bob, bobLibrary);
    const invalid = {
      equipment_id: bobOven,
      urgency: 'NORMAL',
      description: 'Équipement d’une autre organisation',
    };
    const first = await createDraft(alice, aliceSite, key, invalid);
    expect(first.status).toBeGreaterThanOrEqual(400);
    // Même requête : rejouée (même erreur), pas 409 ni réponse enregistrée
    const retry = await createDraft(alice, aliceSite, key, invalid);
    expect(retry.status).toBe(first.status);
    expect(retry.headers['idempotent-replayed']).toBeUndefined();
    // Requête corrigée avec la même clé : exécutée
    const before = await draftCount(aliceOven);
    await createDraft(alice, aliceSite, key, {
      ...invalid,
      equipment_id: aliceOven,
    }).expect(201);
    expect(await draftCount(aliceOven)).toBe(before + 1);
  });

  it('la même requête encore en cours reçoit 409', async () => {
    const key = randomUUID();
    const aliceOven = await newOven(alice, aliceLibrary);
    const path = `/v1/establishments/${aliceSite}/service-requests`;
    const body = {
      equipment_id: aliceOven,
      urgency: 'NORMAL',
      description: 'En cours',
    };
    // Clé prise par une première requête identique, pas encore terminée (verrou actif)
    await owner.query(
      `INSERT INTO app.idempotency_keys
         (user_id, key, method, path, request_hash, locked_until, expires_at)
       VALUES ($1, $2, 'POST', $3, $4, now() + interval '1 minute', now() + interval '1 day')`,
      [
        alice.id,
        key,
        path,
        requestFingerprint({ method: 'POST', path, query: {}, body }),
      ],
    );
    const before = await draftCount(aliceOven);
    const res = await createDraft(alice, aliceSite, key, body).expect(409);
    expect(code(res)).toBe('idempotency_in_progress');
    expect(await draftCount(aliceOven)).toBe(before);

    // Verrou dépassé (instance arrêtée en cours de route) : la tentative suivante reprend la clé
    await owner.query(
      "UPDATE app.idempotency_keys SET locked_until = now() - interval '1 second' WHERE user_id = $1 AND key = $2",
      [alice.id, key],
    );
    await createDraft(alice, aliceSite, key, body).expect(201);
    expect(await draftCount(aliceOven)).toBe(before + 1);
  });

  it('deux utilisateurs peuvent envoyer la même clé, chacun ne voit que les siennes (RLS)', async () => {
    const key = randomUUID();
    const aliceOven = await newOven(alice, aliceLibrary);
    const bobOven = await newOven(bob, bobLibrary);
    const aliceRes = await createDraft(alice, aliceSite, key, {
      equipment_id: aliceOven,
      urgency: 'NORMAL',
      description: 'Clé partagée',
    }).expect(201);
    const bobRes = await createDraft(bob, bobSite, key, {
      equipment_id: bobOven,
      urgency: 'NORMAL',
      description: 'Clé partagée',
    }).expect(201);
    expect(idOf(bobRes)).not.toBe(idOf(aliceRes));

    const visibleTo = async (userId: string) => {
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          userId,
        ]);
        return (
          await runtime.query<{ user_id: string }>(
            'SELECT user_id FROM app.idempotency_keys WHERE key = $1',
            [key],
          )
        ).rows.map((row) => row.user_id);
      } finally {
        await runtime.query('ROLLBACK');
      }
    };
    expect(await visibleTo(alice.id)).toEqual([alice.id]);
    expect(await visibleTo(bob.id)).toEqual([bob.id]);
    expect(await visibleTo('')).toEqual([]);
  });

  it('pièce jointe : même fichier rejoué une fois, autre fichier refusé', async () => {
    const aliceOven = await newOven(alice, aliceLibrary);
    const draft = await createDraft(alice, aliceSite, undefined, {
      equipment_id: aliceOven,
      urgency: 'NORMAL',
      description: 'Photos',
    }).expect(201);
    const upload = (key: string, content: Buffer) =>
      http()
        .post(`/v1/service-requests/${idOf(draft)}/attachments`)
        .set(alice.auth)
        .set('Idempotency-Key', key)
        .attach('file', content, { filename: 'panne.png' });
    const key = randomUUID();
    const first = await upload(key, PNG).expect(201);
    const replay = await upload(key, PNG).expect(201);
    expect(replay.headers['idempotent-replayed']).toBe('true');
    expect(idOf(replay)).toBe(idOf(first));
    const other = await upload(key, OTHER_PNG).expect(422);
    expect(code(other)).toBe('idempotency_key_reused');

    const detail = await http()
      .get(`/v1/service-requests/${idOf(draft)}`)
      .set(alice.auth)
      .expect(200);
    expect(
      (detail.body as { attachments: unknown[] }).attachments,
    ).toHaveLength(1);
  });
});
