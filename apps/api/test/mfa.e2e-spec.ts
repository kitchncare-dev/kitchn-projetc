import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomUUID } from 'node:crypto';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { currentCode, enrollMfa } from './mfa-helper.js';

const PASSWORD = 'Mot de passe très solide 1!';

type Session = {
  auth: { Authorization: string };
  refreshToken: string;
};

/** Second facteur TOTP des administrateurs (F06, lot 3). Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Second facteur des administrateurs (e2e)',
  () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;
    let legalIds: string[];
    let superAdminRoleId: string;
    let adminId: string;
    let adminEmail: string;
    let first: Session;
    let secret: string;
    let recoveryPhrase: string;
    let auditor: { Authorization: string };

    const http = () => request(app.getHttpServer());

    function toSession(body: unknown): Session {
      const b = body as { access_token: string; refresh_token: string };
      return {
        auth: { Authorization: `Bearer ${b.access_token}` },
        refreshToken: b.refresh_token,
      };
    }

    async function register(email: string) {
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
      return {
        id: (res.body as { user: { id: string } }).user.id,
        session: toSession(res.body),
      };
    }

    async function login(): Promise<Session> {
      const res = await http()
        .post('/v1/auth/login')
        .send({ email: adminEmail, password: PASSWORD })
        .expect(200);
      return toSession(res.body);
    }

    async function auditTotal(action: string) {
      const res = await http()
        .get('/v1/admin/audit-logs')
        .query({ action, resource_id: adminId })
        .set(auditor)
        .expect(200);
      return (res.body as { total: number }).total;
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
      superAdminRoleId = (
        await prisma.client.role.findUniqueOrThrow({
          where: { code: 'SUPER_ADMIN' },
        })
      ).id;

      adminEmail = `mfa.${randomUUID()}@example.com`;
      const admin = await register(adminEmail);
      adminId = admin.id;
      first = admin.session;
      const other = await register(`mfa.auditeur.${randomUUID()}@example.com`);
      await enrollMfa(http, other.session.auth);
      auditor = other.session.auth;
      await prisma.client.userRole.createMany({
        data: [
          { userId: adminId, roleId: superAdminRoleId },
          { userId: other.id, roleId: superAdminRoleId },
        ],
      });
    });

    afterAll(async () => {
      await app.close();
    });

    it('exige l’activation du second facteur pour les routes d’administration', async () => {
      await http()
        .get('/v1/admin/roles')
        .set(first.auth)
        .expect(403)
        .expect((res) =>
          expect((res.body as { code: string }).code).toBe(
            'mfa_setup_required',
          ),
        );
      const status = await http()
        .get('/v1/auth/mfa')
        .set(first.auth)
        .expect(200);
      expect(status.body).toEqual({
        enabled: false,
        pending: false,
        session_verified: false,
        required: true,
      });
      // Les routes ordinaires restent accessibles
      await http().get('/v1/me').set(first.auth).expect(200);
      await http()
        .post('/v1/auth/mfa/verify')
        .set(first.auth)
        .send({ code: '123456' })
        .expect(409);
    });

    it('active le second facteur au premier code valide et renvoie la phrase de secours une fois', async () => {
      const setup = await http()
        .post('/v1/auth/mfa/setup')
        .set(first.auth)
        .expect(201);
      secret = (setup.body as { secret: string }).secret;
      expect((setup.body as { otpauth_url: string }).otpauth_url).toContain(
        `secret=${secret}`,
      );

      await http()
        .post('/v1/auth/mfa/verify')
        .set(first.auth)
        .send({ code: currentCode(secret, 5) })
        .expect(422);
      await http()
        .post('/v1/auth/mfa/verify')
        .set(first.auth)
        .send({ code: 'abc' })
        .expect(422);

      const code = currentCode(secret);
      const verify = await http()
        .post('/v1/auth/mfa/verify')
        .set(first.auth)
        .send({ code })
        .expect(200);
      recoveryPhrase = (verify.body as { recovery_phrase: string })
        .recovery_phrase;
      expect(recoveryPhrase).toMatch(/^([A-Z2-9]{4}-){5}[A-Z2-9]{4}$/);
      expect(verify.body).toMatchObject({
        enabled: true,
        session_verified: true,
      });

      await http().get('/v1/admin/roles').set(first.auth).expect(200);
      await http().post('/v1/auth/mfa/setup').set(first.auth).expect(409);
      // Un code déjà utilisé est refusé
      await http()
        .post('/v1/auth/mfa/verify')
        .set(first.auth)
        .send({ code })
        .expect(422);
    });

    it('ne stocke ni le secret ni la phrase de secours en clair', async () => {
      const user = await prisma.client.user.findUniqueOrThrow({
        where: { id: adminId },
      });
      expect(user.mfaSecretEncrypted?.startsWith('v1.')).toBe(true);
      expect(user.mfaSecretEncrypted).not.toContain(secret);
      expect(user.mfaRecoveryHash?.startsWith('$argon2id$')).toBe(true);
    });

    it('demande un code à chaque nouvelle session, conservé à la rotation du refresh token', async () => {
      const second = await login();
      await http()
        .get('/v1/admin/roles')
        .set(second.auth)
        .expect(403)
        .expect((res) =>
          expect((res.body as { code: string }).code).toBe('mfa_required'),
        );
      await http()
        .post('/v1/auth/mfa/verify')
        .set(second.auth)
        .send({ code: currentCode(secret, 1) })
        .expect(200)
        .expect((res) =>
          expect(
            (res.body as { recovery_phrase: unknown }).recovery_phrase,
          ).toBeNull(),
        );
      await http().get('/v1/admin/roles').set(second.auth).expect(200);

      const refreshed = await http()
        .post('/v1/auth/refresh')
        .send({ refresh_token: second.refreshToken })
        .expect(200);
      await http()
        .get('/v1/admin/roles')
        .set(toSession(refreshed.body).auth)
        .expect(200);

      expect(await auditTotal('auth.mfa_enabled')).toBe(1);
      // Code faux et code rejoué ; un code mal formé est refusé par la validation, avant le service
      expect(await auditTotal('auth.mfa_failed')).toBe(2);
    });

    it('la phrase de secours désactive le second facteur, ferme les autres sessions et ne sert qu’une fois', async () => {
      const third = await login();
      await http()
        .post('/v1/auth/mfa/recover')
        .set(third.auth)
        .send({ recovery_phrase: 'AAAA-AAAA-AAAA-AAAA-AAAA-AAAA' })
        .expect(422);
      const recovered = await http()
        .post('/v1/auth/mfa/recover')
        .set(third.auth)
        .send({
          recovery_phrase: recoveryPhrase.toLowerCase().replace(/-/g, ' '),
        })
        .expect(200);
      expect(recovered.body).toMatchObject({
        enabled: false,
        session_verified: false,
        required: true,
      });

      await http().get('/v1/me').set(first.auth).expect(401);
      await http()
        .get('/v1/admin/roles')
        .set(third.auth)
        .expect(403)
        .expect((res) =>
          expect((res.body as { code: string }).code).toBe(
            'mfa_setup_required',
          ),
        );
      await http()
        .post('/v1/auth/mfa/recover')
        .set(third.auth)
        .send({ recovery_phrase: recoveryPhrase })
        .expect(409);
      expect(await auditTotal('auth.mfa_recovered')).toBe(1);

      // Réenrôlement : nouveau secret, nouvelle phrase
      const again = await enrollMfa(http, third.auth);
      expect(again.recoveryPhrase).not.toBe(recoveryPhrase);
      await http().get('/v1/admin/roles').set(third.auth).expect(200);
    });

    it('compte les essais sur un quart d’heure, pas une minute', async () => {
      // La limite est relevée pour les tests (AUTH_RATE_LIMIT) : seule la fenêtre annoncée est contrôlée
      const session = await login();
      const res = await http()
        .post('/v1/auth/mfa/verify')
        .set(session.auth)
        .send({ code: '000000' })
        .expect(422);
      expect(Number(res.headers['x-ratelimit-reset'])).toBeGreaterThan(60);
    });
  },
);
