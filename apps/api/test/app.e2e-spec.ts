import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';

describe('Routes techniques (e2e)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('GET /health renvoie 200 et { status: "OK" }', async () => {
    await request(app.getHttpServer())
      .get('/health')
      .expect(200)
      .expect({ status: 'OK' });
  });

  it('GET /version renvoie la version de l’API', async () => {
    const res = await request(app.getHttpServer()).get('/version').expect(200);
    expect(res.body).toEqual({
      version: expect.stringMatching(/^\d+\.\d+\.\d+/),
    });
  });

  it('chaque réponse porte les en-têtes de sécurité, sans annoncer le serveur', async () => {
    for (const path of ['/health', '/inconnue']) {
      const { headers } = await request(app.getHttpServer()).get(path);
      expect(headers).toMatchObject({
        'x-content-type-options': 'nosniff',
        'x-frame-options': 'DENY',
        'cache-control': 'no-store',
      });
      expect(headers['x-powered-by']).toBeUndefined();
    }
  });

  it('une route inconnue renvoie le format d’erreur unique', async () => {
    await request(app.getHttpServer())
      .get('/inconnue')
      .expect(404)
      .expect({ detail: 'Ressource introuvable', code: 'not_found' });
  });

  it.skipIf(!process.env.E2E_HAS_DATABASE)(
    'GET /dbup renvoie 200 avec une base accessible',
    async () => {
      await request(app.getHttpServer())
        .get('/dbup')
        .expect(200)
        .expect({ status: 'OK' });
    },
  );

  it.skipIf(!!process.env.E2E_HAS_DATABASE)(
    'GET /dbup renvoie 503 sans base',
    async () => {
      await request(app.getHttpServer()).get('/dbup').expect(503).expect({
        detail: 'Base de données indisponible',
        code: 'database_unavailable',
      });
    },
  );

  it('refuse une route protégée sans jeton', async () => {
    await request(app.getHttpServer())
      .get('/v1/me')
      .expect(401)
      .expect({ detail: 'Authentification requise', code: 'unauthorized' });
  });

  it('publie le contrat OpenAPI', async () => {
    const res = await request(app.getHttpServer())
      .get('/openapi.json')
      .expect(200);
    expect(res.body.paths).toHaveProperty('/health');
  });
});
