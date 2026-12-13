import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { randomInt, randomUUID } from 'node:crypto';
import pg from 'pg';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/app.setup.js';
import { PrismaService } from '../src/core/database/prisma.service.js';
import { Mailer } from '../src/modules/mail/mailer.js';
import { MemoryMailer } from '../src/modules/mail/memory-mailer.js';
import { DocumentAlertsService } from '../src/modules/notifications/document-alerts.service.js';
import { NotificationsService } from '../src/modules/notifications/notifications.service.js';
import { enrollMfa } from './mfa-helper.js';

type Auth = { Authorization: string };
type Account = { id: string; email: string; auth: Auth };
type Notification = {
  id: string;
  type: string;
  title: string;
  body: string;
  link: string | null;
  data: Record<string, unknown> | null;
  read_at: string | null;
};
type Page = { items: Notification[]; total: number; unread_count: number };

const PDF = Buffer.from('%PDF-1.7\n% justificatif\n');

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

/** Jeton présent dans un lien d'e-mail (texte brut). */
/** Base sous le rôle propriétaire (hors RLS) : recule une date pour simuler le temps qui passe. */
function ownerUrl(): string {
  const url = new URL(process.env.E2E_OWNER_DATABASE_URL ?? '');
  url.searchParams.delete('schema');
  return url.toString();
}

function tokenFrom(text: string, path: string): string {
  const match = new RegExp(`${path}\\?token=([A-Za-z0-9_-]+)`).exec(text);
  if (!match) throw new Error(`Aucun lien ${path} dans l'e-mail`);
  return match[1];
}

/** Notifications et e-mails (F12) sur une vraie base. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)('Notifications (e2e)', () => {
  let app: INestApplication<App>;
  let mailer: MemoryMailer;
  let notifications: NotificationsService;
  let runtime: pg.Client;
  let legalIds: string[];
  let alice: Account;
  let bob: Account;

  const http = () => request(app.getHttpServer());
  const code = (res: { body: unknown }) => (res.body as { code: string }).code;

  async function register(prefix = 'notifications'): Promise<Account> {
    const email = `${prefix}.${randomUUID()}@example.com`;
    const res = await http()
      .post('/v1/auth/register')
      .send({
        email,
        password: 'Mot de passe très solide 1!',
        first_name: 'Jeanne',
        last_name: 'Martin',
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

  const list = async (account: Account, query: object = {}) =>
    (
      await http()
        .get('/v1/me/notifications')
        .query(query)
        .set(account.auth)
        .expect(200)
    ).body as Page;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    mailer = app.get(Mailer) as MemoryMailer;
    notifications = app.get(NotificationsService);
    // Rôle de l'API (soumis à la RLS)
    const url = new URL(process.env.DATABASE_URL ?? '');
    url.searchParams.delete('schema');
    runtime = new pg.Client({ connectionString: url.toString() });
    await runtime.connect();
    const legal = await http().get('/v1/legal-documents/current').expect(200);
    legalIds = (legal.body as { id: string }[]).map((document) => document.id);
    alice = await register();
    bob = await register();
  });

  afterAll(async () => {
    await runtime.end();
    await app.close();
  });

  describe('e-mails de compte (F02)', () => {
    it('envoie un lien de vérification à l’inscription, qui vérifie l’adresse une seule fois', async () => {
      const account = await register('verify');
      const [mail] = mailer.to(account.email);
      expect(mail).toMatchObject({
        category: 'email_verification',
        subject: expect.stringContaining('adresse') as unknown,
      });
      expect(mail.text).toContain('Jeanne');
      const token = tokenFrom(mail.text, '/verify-email');

      const me = async () =>
        (await http().get('/v1/me').set(account.auth).expect(200)).body as {
          email_verified: boolean;
        };
      expect((await me()).email_verified).toBe(false);

      await http()
        .post('/v1/auth/email-verification/confirm')
        .send({ token })
        .expect(204);
      expect((await me()).email_verified).toBe(true);

      // Jeton consommé ; adresse déjà vérifiée : pas de nouveau lien
      expect(
        code(
          await http()
            .post('/v1/auth/email-verification/confirm')
            .send({ token })
            .expect(400),
        ),
      ).toBe('invalid_verification_token');
      expect(
        code(
          await http()
            .post('/v1/auth/email-verification/request')
            .set(account.auth)
            .expect(409),
        ),
      ).toBe('email_already_verified');
    });

    it('un nouveau lien rend caduc le précédent ; jeton inconnu refusé ; demande réservée aux connectés', async () => {
      const account = await register('verify');
      const first = tokenFrom(
        mailer.to(account.email)[0].text,
        '/verify-email',
      );
      await http()
        .post('/v1/auth/email-verification/request')
        .set(account.auth)
        .expect(202);
      const mails = mailer.to(account.email);
      expect(mails).toHaveLength(2);
      const second = tokenFrom(mails[1].text, '/verify-email');

      await http()
        .post('/v1/auth/email-verification/confirm')
        .send({ token: first })
        .expect(400);
      await http()
        .post('/v1/auth/email-verification/confirm')
        .send({ token: 'x'.repeat(43) })
        .expect(400);
      await http()
        .post('/v1/auth/email-verification/confirm')
        .send({ token: second })
        .expect(204);
      await http().post('/v1/auth/email-verification/request').expect(401);
    });

    it('envoie le lien de réinitialisation du mot de passe par e-mail (rien pour une adresse inconnue)', async () => {
      const before = mailer.sent.length;
      await http()
        .post('/v1/auth/password-reset/request')
        .send({ email: `inconnu.${randomUUID()}@example.com` })
        .expect(202);
      expect(mailer.sent.length).toBe(before);

      await http()
        .post('/v1/auth/password-reset/request')
        .send({ email: alice.email })
        .expect(202);
      const mail = mailer
        .to(alice.email)
        .find((message) => message.category === 'password_reset');
      expect(mail?.text).toContain('30 minutes');
      const token = tokenFrom(mail?.text ?? '', '/reset-password');
      await http()
        .post('/v1/auth/password-reset/confirm')
        .send({ token, new_password: 'Nouveau mot de passe très solide 2!' })
        .expect(204);
      // Sessions fermées par la réinitialisation : nouvelle connexion
      const login = await http()
        .post('/v1/auth/login')
        .send({
          email: alice.email,
          password: 'Nouveau mot de passe très solide 2!',
        })
        .expect(200);
      alice.auth = {
        Authorization: `Bearer ${(login.body as { access_token: string }).access_token}`,
      };
    });
  });

  describe('centre de notifications', () => {
    it('liste, compte, marque comme lu ; une notification n’est envoyée qu’une fois (dedupe_key)', async () => {
      const input = {
        type: 'test.reminder',
        title: 'Rappel',
        body: 'Contenu du rappel',
        link: '/tableau-de-bord',
        data: { n: 1 },
        dedupeKey: `test:${randomUUID()}`,
      };
      const recipient = {
        id: alice.id,
        email: alice.email,
        firstName: 'Jeanne',
      };
      expect(await notifications.notify(recipient, input)).toBe(true);
      expect(await notifications.notify(recipient, input)).toBe(false);
      await notifications.notify(recipient, {
        type: 'test.info',
        title: 'Information',
        body: 'Autre contenu',
      });

      const page = await list(alice);
      expect(page).toMatchObject({ total: 2, unread_count: 2 });
      // Plus récente d'abord
      expect(page.items.map((item) => item.type)).toEqual([
        'test.info',
        'test.reminder',
      ]);
      expect(page.items[1]).toMatchObject({
        title: 'Rappel',
        link: '/tableau-de-bord',
        data: { n: 1 },
        read_at: null,
      });
      expect((await list(bob)).total).toBe(0);

      const reminder = page.items[1];
      await http()
        .post(`/v1/me/notifications/${reminder.id}/read`)
        .set(alice.auth)
        .expect(200);
      const unread = await list(alice, { unread_only: 'true' });
      expect(unread.items.map((item) => item.type)).toEqual(['test.info']);
      expect(
        (
          await http()
            .get('/v1/me/notifications/unread-count')
            .set(alice.auth)
            .expect(200)
        ).body,
      ).toEqual({ unread_count: 1 });

      await http()
        .post('/v1/me/notifications/read-all')
        .set(alice.auth)
        .expect(200);
      expect((await list(alice)).unread_count).toBe(0);
      await http().get('/v1/me/notifications').expect(401);
      await http()
        .get('/v1/me/notifications')
        .query({ unread_only: 'peut-être' })
        .set(alice.auth)
        .expect(422);
    });

    it('isolation : un autre compte ne voit ni ne marque les notifications d’autrui, y compris en base', async () => {
      const [mine] = (await list(alice)).items;
      expect(
        code(
          await http()
            .post(`/v1/me/notifications/${mine.id}/read`)
            .set(bob.auth)
            .expect(404),
        ),
      ).toBe('notification_not_found');

      // Rôle de l'API soumis à la RLS : rien sans utilisateur, rien pour un autre, tout pour le destinataire
      const asUser = async (userId: string | null) => {
        await runtime.query('BEGIN');
        try {
          if (userId)
            await runtime.query("SELECT set_config('app.user_id', $1, true)", [
              userId,
            ]);
          return (
            await runtime.query<{ count: string }>(
              'SELECT count(*) FROM app.notifications WHERE user_id = $1',
              [alice.id],
            )
          ).rows[0].count;
        } finally {
          await runtime.query('ROLLBACK');
        }
      };
      expect(await asUser(null)).toBe('0');
      expect(await asUser(bob.id)).toBe('0');
      expect(await asUser(alice.id)).toBe('2');
      // Écrire pour un autre est refusé par la politique
      await runtime.query('BEGIN');
      try {
        await runtime.query("SELECT set_config('app.user_id', $1, true)", [
          bob.id,
        ]);
        await expect(
          runtime.query(
            `INSERT INTO app.notifications (id, user_id, type, title, body, updated_at)
             VALUES (gen_random_uuid(), $1, 'test.x', 'x', 'x', now())`,
            [alice.id],
          ),
        ).rejects.toThrow(/row-level security/);
      } finally {
        await runtime.query('ROLLBACK');
      }
    });
  });

  describe('suppression (2026-12-10)', () => {
    it('supprime une notification ou toutes les lues ; effacées de la base 2 jours après', async () => {
      const recipient = { id: bob.id, email: bob.email, firstName: 'Paul' };
      for (const n of [1, 2, 3])
        await notifications.notify(recipient, {
          type: 'test.cleanup',
          title: `Notification ${n}`,
          body: 'Contenu',
          dedupeKey: `cleanup:${randomUUID()}`,
        });
      const [first, second, third] = (await list(bob)).items;
      await http()
        .delete(`/v1/me/notifications/${first.id}`)
        .set(bob.auth)
        .expect(204);
      expect(
        code(
          await http()
            .delete(`/v1/me/notifications/${first.id}`)
            .set(bob.auth)
            .expect(404),
        ),
      ).toBe('notification_not_found');
      // Un autre compte ne supprime pas les notifications d'autrui
      await http()
        .delete(`/v1/me/notifications/${second.id}`)
        .set(alice.auth)
        .expect(404);
      expect(await list(bob)).toMatchObject({ total: 2, unread_count: 2 });

      // « Supprimer les lues » ne touche pas aux non lues
      await http()
        .post(`/v1/me/notifications/${second.id}/read`)
        .set(bob.auth)
        .expect(200);
      expect(
        (
          await http()
            .delete('/v1/me/notifications')
            .query({ read_only: 'true' })
            .set(bob.auth)
            .expect(200)
        ).body,
      ).toEqual({ unread_count: 1 });
      expect((await list(bob)).items.map((item) => item.id)).toEqual([
        third.id,
      ]);
      await http().delete('/v1/me/notifications').set(bob.auth).expect(200);
      expect(await list(bob)).toMatchObject({ total: 0, unread_count: 0 });

      // Purge : seules les notifications supprimées depuis plus de 2 jours sont effacées de la base
      const owner = new pg.Client({
        connectionString: ownerUrl(),
      });
      await owner.connect();
      try {
        await owner.query(
          "UPDATE app.notifications SET deleted_at = now() - interval '3 days' WHERE id = $1",
          [first.id],
        );
        await notifications.purgeDeleted();
        const { rows } = await owner.query<{ id: string }>(
          'SELECT id FROM app.notifications WHERE id = ANY($1::uuid[])',
          [[first.id, second.id, third.id]],
        );
        expect(rows.map((row) => row.id).sort()).toEqual(
          [second.id, third.id].sort(),
        );
      } finally {
        await owner.end();
      }
    });
  });

  describe('alertes des justificatifs (F10, R20)', () => {
    it('prévient 3 semaines avant, à l’expiration, puis au blocage ; une seule fois par étape', async () => {
      const tech = await register('alerts');
      const admin = await register('alerts-admin');
      await enrollMfa(http, admin.auth);
      const prisma = app.get(PrismaService);
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdmin.id },
      });

      const profileId = (
        (
          await http()
            .post('/v1/me/technician-profile')
            .set(tech.auth)
            .send({
              legal_name: 'Martin Froid',
              siret: randomSiret(),
              address_line1: '4 rue des Artisans',
              postal_code: '69007',
              city: 'Lyon',
            })
            .expect(201)
        ).body as { id: string }
      ).id;
      const year = new Date().getUTCFullYear() + 1;
      const insuranceExpires = `${year}-12-31`;
      const upload = (type: string, expiresOn?: string) => {
        const req = http()
          .post('/v1/me/technician-profile/documents')
          .set(tech.auth)
          .field('document_type', type);
        if (expiresOn) req.field('expires_on', expiresOn);
        return req
          .attach('file', PDF, {
            filename: `${type.toLowerCase()}.pdf`,
            contentType: 'application/pdf',
          })
          .expect(201);
      };
      await upload('REGISTRATION');
      await upload('IDENTITY', `${year + 1}-12-31`);
      await upload('INSURANCE', insuranceExpires);
      const alerts = app.get(DocumentAlertsService);
      const mine = async () =>
        (await list(tech)).items.filter((item) =>
          item.type.startsWith('technician_document.'),
        );

      // Dossier pas encore accepté : aucune alerte
      await alerts.run(new Date(`${year}-12-20T00:00:00Z`));
      expect(await mine()).toHaveLength(0);

      await http()
        .post('/v1/me/technician-profile/submit')
        .set(tech.auth)
        .expect(200);
      for (const action of ['start-review', 'accept'])
        await http()
          .post(`/v1/admin/technician-profiles/${profileId}/${action}`)
          .set(admin.auth)
          .send({})
          .expect(200);

      // Échéance lointaine : rien
      await alerts.run(new Date(`${year}-11-01T00:00:00Z`));
      expect(await mine()).toHaveLength(0);

      // J-11 : bientôt expiré (une seule fois même si la tâche est rejouée)
      await alerts.run(new Date(`${year}-12-20T00:00:00Z`));
      await alerts.run(new Date(`${year}-12-21T00:00:00Z`));
      let seen = await mine();
      expect(seen).toHaveLength(1);
      expect(seen[0]).toMatchObject({
        type: 'technician_document.expiring_soon',
        link: '/technicien/dossier',
        data: { document_type: 'INSURANCE', expires_on: insuranceExpires },
      });
      expect(seen[0].body).toContain('31 décembre');

      // Expiré (grâce de 7 jours), puis bloqué
      await alerts.run(new Date(`${year + 1}-01-02T00:00:00Z`));
      await alerts.run(new Date(`${year + 1}-01-10T00:00:00Z`));
      await alerts.run(new Date(`${year + 1}-01-11T00:00:00Z`));
      seen = await mine();
      expect(seen.map((item) => item.type)).toEqual([
        'technician_document.blocked',
        'technician_document.expired',
        'technician_document.expiring_soon',
      ]);
      expect(seen[1].body).toContain('8 janvier');

      // Un e-mail par alerte, avec le lien vers le dossier
      const mails = mailer
        .to(tech.email)
        .filter((mail) => mail.category.startsWith('technician_document.'));
      expect(mails).toHaveLength(3);
      expect(mails[0].text).toContain('/technicien/dossier');
    });
  });
});
