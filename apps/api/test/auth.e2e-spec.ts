import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';

/** Parcours F02 sur une vraie base (DATABASE_URL). Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Comptes et authentification (e2e)',
  () => {
    let app: INestApplication<App>;
    let legalIds: string[];
    let prisma: PrismaService;
    const password = 'Mot de passe très solide 1!';

    const http = () => request(app.getHttpServer());
    const uniqueEmail = () => `marie.${randomUUID()}@example.com`;

    async function register(email = uniqueEmail()) {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email,
          password,
          first_name: 'Marie',
          last_name: 'Durand',
          accepted_legal_document_ids: legalIds,
          device: { name: 'Test', type: 'WEB' },
        })
        .expect(201);
      return res.body as {
        access_token: string;
        refresh_token: string;
        session_id: string;
        user: { id: string; email: string };
      };
    }

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({
        imports: [AppModule],
      }).compile();
      app = moduleRef.createNestApplication();
      configureApp(app);
      await app.init();
      prisma = app.get(PrismaService);
      const res = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (res.body as { id: string }[]).map((document) => document.id);
    });

    afterAll(async () => {
      await app.close();
    });

    it('publie les documents légaux en vigueur (version 0 provisoire)', async () => {
      const res = await http().get('/v1/legal-documents/current').expect(200);
      expect(res.body).toHaveLength(2);
      expect(
        (res.body as { type: string }[]).map((d) => d.type).sort(),
      ).toEqual(['PRIVACY', 'TERMS']);
    });

    it('crée un compte, ouvre une session et ne renvoie jamais le mot de passe', async () => {
      const email = uniqueEmail();
      const body = await register(email);
      expect(body.user.email).toBe(email);
      expect(JSON.stringify(body)).not.toContain('password');
      expect(body.access_token).toBeTruthy();
      expect(body.refresh_token).toBeTruthy();
    });

    it('refuse l’inscription sans acceptation des documents en vigueur', async () => {
      await http()
        .post('/v1/auth/register')
        .send({
          email: uniqueEmail(),
          password,
          first_name: 'A',
          last_name: 'B',
          accepted_legal_document_ids: [legalIds[0]],
        })
        .expect(422)
        .expect((res) =>
          expect(res.body.code).toBe('legal_acceptance_required'),
        );
    });

    it('refuse une adresse déjà utilisée, quelle que soit la casse', async () => {
      const email = uniqueEmail();
      await register(email);
      await http()
        .post('/v1/auth/register')
        .send({
          email: email.toUpperCase(),
          password,
          first_name: 'A',
          last_name: 'B',
          accepted_legal_document_ids: legalIds,
        })
        .expect(409)
        .expect((res) => expect(res.body.code).toBe('email_taken'));
    });

    it('enregistre l’adresse en minuscules et connecte quelle que soit la casse saisie', async () => {
      const email = uniqueEmail();
      const typed = `  ${email.charAt(0).toUpperCase()}${email.slice(1).toUpperCase()} `;
      const body = await register(typed);
      expect(body.user.email).toBe(email.toLowerCase());
      await http()
        .post('/v1/auth/login')
        .send({ email: email.toLowerCase(), password })
        .expect(200);
      await http()
        .post('/v1/auth/login')
        .send({ email: email.toUpperCase(), password })
        .expect(200);
    });

    it('exige 8 caractères dont un chiffre, une majuscule et un caractère spécial', async () => {
      const attempt = (candidate: string) =>
        http().post('/v1/auth/register').send({
          email: uniqueEmail(),
          password: candidate,
          first_name: 'A',
          last_name: 'B',
          accepted_legal_document_ids: legalIds,
        });
      const refused = await attempt('motdepasse').expect(422);
      expect(refused.body.errors).toEqual([
        {
          field: 'password',
          messages: [
            'Le mot de passe doit contenir au moins un chiffre, une majuscule et un caractère spécial.',
          ],
        },
      ]);
      const almost = await attempt('Motdepasse1').expect(422);
      expect(almost.body.errors[0].messages).toEqual([
        'Le mot de passe doit contenir au moins un caractère spécial.',
      ]);
      await attempt('Ab1!').expect(422);
      await attempt('Abcde1!x').expect(201);
    });

    it('refuse un mot de passe trop court et un champ inconnu', async () => {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: uniqueEmail(),
          password: 'court',
          first_name: 'A',
          last_name: 'B',
          accepted_legal_document_ids: legalIds,
          role: 'SUPER_ADMIN',
        })
        .expect(422);
      const fields = (res.body.errors as { field: string }[]).map(
        (error) => error.field,
      );
      expect(fields).toEqual(expect.arrayContaining(['password', 'role']));
    });

    it('connecte avec le bon mot de passe, refuse sinon sans dire si le compte existe', async () => {
      const { user } = await register();
      await http()
        .post('/v1/auth/login')
        .send({ email: user.email, password })
        .expect(200);
      const wrong = await http()
        .post('/v1/auth/login')
        .send({ email: user.email, password: 'mauvais mot de passe' })
        .expect(401);
      const unknown = await http()
        .post('/v1/auth/login')
        .send({ email: uniqueEmail(), password })
        .expect(401);
      expect(wrong.body).toEqual(unknown.body);
      expect(wrong.body.code).toBe('invalid_credentials');
    });

    it('protège /v1/me et renvoie le profil avec un access token', async () => {
      await http()
        .get('/v1/me')
        .expect(401)
        .expect((res) => expect(res.body.code).toBe('unauthorized'));
      await http()
        .get('/v1/me')
        .set('Authorization', 'Bearer faux')
        .expect(401);
      const { access_token, user } = await register();
      const res = await http()
        .get('/v1/me')
        .set('Authorization', `Bearer ${access_token}`)
        .expect(200);
      expect(res.body).toMatchObject({
        id: user.id,
        first_name: 'Marie',
        pending_legal_document_ids: [],
      });
    });

    it('modifie le profil', async () => {
      const { access_token } = await register();
      const res = await http()
        .patch('/v1/me')
        .set('Authorization', `Bearer ${access_token}`)
        .send({ first_name: 'Marie-Anne', phone: '+33 6 12 34 56 78' })
        .expect(200);
      expect(res.body).toMatchObject({
        first_name: 'Marie-Anne',
        phone: '+33 6 12 34 56 78',
      });
    });

    it('renouvelle les jetons et révoque toute la session si un ancien refresh token est réutilisé', async () => {
      const first = await register();
      const second = await http()
        .post('/v1/auth/refresh')
        .send({ refresh_token: first.refresh_token })
        .expect(200);
      expect(second.body.refresh_token).not.toBe(first.refresh_token);
      expect(second.body.session_id).toBe(first.session_id);

      // Réutilisation de l'ancien jeton après le délai de tolérance : vol probable, toute la session est fermée.
      await prisma.client.authSession.updateMany({
        where: { tokenFamilyId: first.session_id, rotatedAt: { not: null } },
        data: { rotatedAt: new Date(Date.now() - 60_000) },
      });
      await http()
        .post('/v1/auth/refresh')
        .send({ refresh_token: first.refresh_token })
        .expect(401)
        .expect((res) => expect(res.body.code).toBe('refresh_token_reused'));
      await http()
        .post('/v1/auth/refresh')
        .send({ refresh_token: second.body.refresh_token })
        .expect(401);
      await http()
        .get('/v1/me')
        .set('Authorization', `Bearer ${second.body.access_token}`)
        .expect(401);
    });

    it('accepte deux renouvellements simultanés avec le même refresh token sans fermer la session', async () => {
      const first = await register();
      const [a, b] = await Promise.all([
        http()
          .post('/v1/auth/refresh')
          .send({ refresh_token: first.refresh_token }),
        http()
          .post('/v1/auth/refresh')
          .send({ refresh_token: first.refresh_token }),
      ]);
      expect([a.status, b.status]).toEqual([200, 200]);
      expect(a.body.session_id).toBe(first.session_id);
      expect(b.body.session_id).toBe(first.session_id);
      expect(a.body.refresh_token).not.toBe(b.body.refresh_token);

      // Les deux jetons restent utilisables ; la session n'apparaît qu'une fois.
      for (const res of [a, b]) {
        await http()
          .get('/v1/me')
          .set('Authorization', `Bearer ${res.body.access_token}`)
          .expect(200);
        await http()
          .post('/v1/auth/refresh')
          .send({ refresh_token: res.body.refresh_token })
          .expect(200);
      }
      const sessions = await http()
        .get('/v1/auth/sessions')
        .set('Authorization', `Bearer ${a.body.access_token}`)
        .expect(200);
      expect(sessions.body).toHaveLength(1);
    });

    it('refuse le délai de tolérance une fois la session fermée', async () => {
      const first = await register();
      const second = await http()
        .post('/v1/auth/refresh')
        .send({ refresh_token: first.refresh_token })
        .expect(200);
      await http()
        .post('/v1/auth/logout')
        .set('Authorization', `Bearer ${second.body.access_token}`)
        .expect(204);
      await http()
        .post('/v1/auth/refresh')
        .send({ refresh_token: first.refresh_token })
        .expect(401);
    });

    it('liste et révoque les sessions, déconnecte', async () => {
      const first = await register();
      const login = await http()
        .post('/v1/auth/login')
        .send({ email: first.user.email, password })
        .expect(200);
      const auth = { Authorization: `Bearer ${first.access_token}` };

      const sessions = await http()
        .get('/v1/auth/sessions')
        .set(auth)
        .expect(200);
      expect(sessions.body).toHaveLength(2);
      expect(
        (sessions.body as { current: boolean }[]).filter((s) => s.current),
      ).toHaveLength(1);

      await http()
        .delete(`/v1/auth/sessions/${login.body.session_id}`)
        .set(auth)
        .expect(204);
      await http()
        .get('/v1/me')
        .set('Authorization', `Bearer ${login.body.access_token}`)
        .expect(401);
      await http()
        .delete(`/v1/auth/sessions/${randomUUID()}`)
        .set(auth)
        .expect(404);

      await http().post('/v1/auth/logout').set(auth).expect(204);
      await http().get('/v1/me').set(auth).expect(401);
    });

    it('change le mot de passe et ferme les autres sessions', async () => {
      const first = await register();
      const other = await http()
        .post('/v1/auth/login')
        .send({ email: first.user.email, password })
        .expect(200);
      const auth = { Authorization: `Bearer ${first.access_token}` };

      await http()
        .post('/v1/me/password')
        .set(auth)
        .send({
          current_password: 'mauvais',
          new_password: 'Nouveau mot de passe solide 2!',
        })
        .expect(422);
      await http()
        .post('/v1/me/password')
        .set(auth)
        .send({
          current_password: password,
          new_password: 'Nouveau mot de passe solide 2!',
        })
        .expect(204);

      await http().get('/v1/me').set(auth).expect(200);
      await http()
        .get('/v1/me')
        .set('Authorization', `Bearer ${other.body.access_token}`)
        .expect(401);
      await http()
        .post('/v1/auth/login')
        .send({ email: first.user.email, password })
        .expect(401);
      await http()
        .post('/v1/auth/login')
        .send({
          email: first.user.email,
          password: 'Nouveau mot de passe solide 2!',
        })
        .expect(200);
    });

    it('enregistre une acceptation de document légal (idempotent) et refuse un document inconnu', async () => {
      const { access_token } = await register();
      const auth = { Authorization: `Bearer ${access_token}` };
      await http()
        .post('/v1/me/legal-acceptances')
        .set(auth)
        .send({ legal_document_ids: legalIds })
        .expect(204);
      await http()
        .post('/v1/me/legal-acceptances')
        .set(auth)
        .send({ legal_document_ids: [randomUUID()] })
        .expect(422)
        .expect((res) => expect(res.body.code).toBe('unknown_legal_document'));
    });
  },
);
