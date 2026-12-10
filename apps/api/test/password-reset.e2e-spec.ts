import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import {
  PasswordResetNotifier,
  type PasswordResetRecipient,
} from '../src/modules/auth/password-reset.notifier.js';

/** Faux envoi d'e-mail : garde le dernier jeton envoyé à chaque adresse. */
class CapturingNotifier extends PasswordResetNotifier {
  readonly tokens = new Map<string, string>();
  send(recipient: PasswordResetRecipient, token: string): Promise<void> {
    this.tokens.set(recipient.email, token);
    return Promise.resolve();
  }
}

/** Réinitialisation du mot de passe (F02b) sur une vraie base. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Réinitialisation du mot de passe (e2e)',
  () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;
    let legalIds: string[];
    const notifier = new CapturingNotifier();
    const password = 'Mot de passe très solide 1!';
    const newPassword = 'Nouveau mot de passe très solide 2!';

    const http = () => request(app.getHttpServer());

    async function register() {
      const email = `reset.${randomUUID()}@example.com`;
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email,
          password,
          first_name: 'Marie',
          last_name: 'Durand',
          accepted_legal_document_ids: legalIds,
        })
        .expect(201);
      return {
        email,
        accessToken: (res.body as { access_token: string }).access_token,
      };
    }

    async function requestToken(email: string): Promise<string> {
      await http()
        .post('/v1/auth/password-reset/request')
        .send({ email })
        .expect(202);
      const token = notifier.tokens.get(email);
      if (!token) throw new Error('Aucun jeton envoyé');
      return token;
    }

    beforeAll(async () => {
      const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
        .overrideProvider(PasswordResetNotifier)
        .useValue(notifier)
        .compile();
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

    it('répond pareil pour une adresse inconnue, sans rien envoyer', async () => {
      const email = `inconnu.${randomUUID()}@example.com`;
      await http()
        .post('/v1/auth/password-reset/request')
        .send({ email })
        .expect(202);
      expect(notifier.tokens.has(email)).toBe(false);
    });

    it('ne stocke que l’empreinte du jeton', async () => {
      const { email } = await register();
      const token = await requestToken(email);
      const stored = await prisma.client.passwordResetToken.findMany({
        where: { user: { email } },
      });
      expect(stored).toHaveLength(1);
      expect(stored[0].tokenHash).not.toContain(token);
    });

    it('change le mot de passe, ferme toutes les sessions, et le jeton ne sert qu’une fois', async () => {
      const { email, accessToken } = await register();
      const token = await requestToken(email);

      await http()
        .post('/v1/auth/password-reset/confirm')
        .send({ token, new_password: newPassword })
        .expect(204);

      await http()
        .get('/v1/me')
        .set('Authorization', `Bearer ${accessToken}`)
        .expect(401);
      await http().post('/v1/auth/login').send({ email, password }).expect(401);
      await http()
        .post('/v1/auth/login')
        .send({ email, password: newPassword })
        .expect(200);
      await http()
        .post('/v1/auth/password-reset/confirm')
        .send({ token, new_password: 'Encore un autre mot de passe 3!' })
        .expect(400)
        .expect((res) => expect(res.body.code).toBe('invalid_reset_token'));
    });

    it('une nouvelle demande rend caduc le jeton précédent', async () => {
      const { email } = await register();
      const first = await requestToken(email);
      const second = await requestToken(email);
      expect(second).not.toBe(first);
      await http()
        .post('/v1/auth/password-reset/confirm')
        .send({ token: first, new_password: newPassword })
        .expect(400);
      await http()
        .post('/v1/auth/password-reset/confirm')
        .send({ token: second, new_password: newPassword })
        .expect(204);
    });

    it('refuse un jeton expiré ou inconnu', async () => {
      const { email } = await register();
      const token = await requestToken(email);
      const past = new Date(Date.now() - 60 * 60 * 1000);
      await prisma.client.passwordResetToken.updateMany({
        where: { user: { email } },
        data: { createdAt: new Date(past.getTime() - 60_000), expiresAt: past },
      });
      await http()
        .post('/v1/auth/password-reset/confirm')
        .send({ token, new_password: newPassword })
        .expect(400);
      await http()
        .post('/v1/auth/password-reset/confirm')
        .send({ token: 'x'.repeat(43), new_password: newPassword })
        .expect(400);
    });

    it('refuse un nouveau mot de passe trop court', async () => {
      await http()
        .post('/v1/auth/password-reset/confirm')
        .send({ token: 'x'.repeat(43), new_password: 'court' })
        .expect(422);
    });
  },
);
