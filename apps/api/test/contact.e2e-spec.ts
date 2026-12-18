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

type Account = { id: string; auth: { Authorization: string } };
type ContactMessageBody = {
  id: string;
  name: string;
  email: string;
  subject: string;
  message: string;
  status: 'OPEN' | 'HANDLED';
  handled_at: string | null;
  handled_by_id: string | null;
};
type ListBody = {
  items: ContactMessageBody[];
  total: number;
  open_count: number;
};

const PASSWORD = 'Mot de passe très solide 1!';

/** Page « Nous contacter » : dépôt sans compte, lecture et suivi réservés à l'administration. Ignoré sans base. */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Messages de contact (e2e)',
  () => {
    let app: INestApplication<App>;
    let prisma: PrismaService;
    let runtime: pg.Client;
    let legalIds: string[];
    let admin: Account;
    let member: Account;
    const marker = randomUUID().slice(0, 8);

    const http = () => request(app.getHttpServer());

    async function register(): Promise<Account> {
      const res = await http()
        .post('/v1/auth/register')
        .send({
          email: `contact.${randomUUID()}@example.com`,
          password: PASSWORD,
          first_name: 'Paul',
          last_name: 'Martin',
          accepted_legal_document_ids: legalIds,
        })
        .expect(201);
      const body = res.body as { access_token: string; user: { id: string } };
      const auth = { Authorization: `Bearer ${body.access_token}` };
      await enrollMfa(http, auth);
      return { id: body.user.id, auth };
    }

    async function send(subject: string) {
      await http()
        .post('/v1/contact-messages')
        .send({
          name: '  Marie Durand ',
          email: 'Marie.Durand@Example.com',
          subject,
          message: 'Bonjour, je souhaite en savoir plus sur vos services.',
        })
        .expect(204);
    }

    async function findBySubject(subject: string): Promise<ContactMessageBody> {
      const res = await http()
        .get('/v1/admin/contact-messages')
        .query({ limit: '100' })
        .set(admin.auth)
        .expect(200);
      const found = (res.body as ListBody).items.find(
        (item) => item.subject === subject,
      );
      if (!found) throw new Error(`message « ${subject} » introuvable`);
      return found;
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

      const res = await http().get('/v1/legal-documents/current').expect(200);
      legalIds = (res.body as { id: string }[]).map((document) => document.id);
      admin = await register();
      member = await register();
      const superAdmin = await prisma.client.role.findUniqueOrThrow({
        where: { code: 'SUPER_ADMIN' },
      });
      await prisma.client.userRole.create({
        data: { userId: admin.id, roleId: superAdmin.id },
      });
    });

    afterAll(async () => {
      await runtime.end();
      await app.close();
    });

    it('enregistre un message sans compte, nettoyé et normalisé', async () => {
      const subject = `Devenir technicien ${marker}`;
      await send(subject);
      const message = await findBySubject(subject);
      expect(message).toMatchObject({
        name: 'Marie Durand',
        email: 'marie.durand@example.com',
        status: 'OPEN',
        handled_at: null,
        handled_by_id: null,
      });
    });

    it('refuse un message incomplet ou mal formé', async () => {
      await http()
        .post('/v1/contact-messages')
        .send({
          name: 'A',
          email: 'pas-une-adresse',
          subject: 'x',
          message: 'court',
        })
        .expect(422);
      await http()
        .post('/v1/contact-messages')
        .send({
          name: 'Marie',
          email: 'marie@example.com',
          subject: 'Sujet',
          message: 'Un message assez long.',
          handled_at: new Date().toISOString(),
        })
        .expect(422);
    });

    it('réserve la lecture et le suivi à l’administration', async () => {
      await http().get('/v1/admin/contact-messages').expect(401);
      await http()
        .get('/v1/admin/contact-messages')
        .set(member.auth)
        .expect(403);
      const subject = `Accès ${marker}`;
      await send(subject);
      const message = await findBySubject(subject);
      await http()
        .post(`/v1/admin/contact-messages/${message.id}/handle`)
        .set(member.auth)
        .expect(403);
    });

    it('marque traité puis remet à traiter ; filtre par statut', async () => {
      const subject = `Suivi ${marker}`;
      await send(subject);
      const message = await findBySubject(subject);
      const before = (
        await http()
          .get('/v1/admin/contact-messages')
          .query({ status: 'OPEN', limit: '100' })
          .set(admin.auth)
          .expect(200)
      ).body as ListBody;
      expect(before.items.some((item) => item.id === message.id)).toBe(true);
      expect(before.open_count).toBe(before.total);

      const handled = (
        await http()
          .post(`/v1/admin/contact-messages/${message.id}/handle`)
          .set(admin.auth)
          .expect(200)
      ).body as ContactMessageBody;
      expect(handled).toMatchObject({
        status: 'HANDLED',
        handled_by_id: admin.id,
      });
      // Idempotent : la première date est conservée
      const again = (
        await http()
          .post(`/v1/admin/contact-messages/${message.id}/handle`)
          .set(admin.auth)
          .expect(200)
      ).body as ContactMessageBody;
      expect(again.handled_at).toBe(handled.handled_at);

      const done = (
        await http()
          .get('/v1/admin/contact-messages')
          .query({ status: 'HANDLED', limit: '100' })
          .set(admin.auth)
          .expect(200)
      ).body as ListBody;
      expect(done.items.some((item) => item.id === message.id)).toBe(true);
      expect(done.open_count).toBe(before.open_count - 1);

      const reopened = (
        await http()
          .post(`/v1/admin/contact-messages/${message.id}/reopen`)
          .set(admin.auth)
          .expect(200)
      ).body as ContactMessageBody;
      expect(reopened).toMatchObject({
        status: 'OPEN',
        handled_at: null,
        handled_by_id: null,
      });

      await http()
        .post(`/v1/admin/contact-messages/${randomUUID()}/handle`)
        .set(admin.auth)
        .expect(404);
      await http()
        .get('/v1/admin/contact-messages')
        .query({ status: 'INCONNU' })
        .set(admin.auth)
        .expect(422);
    });

    it('en base : dépôt possible sans utilisateur, lecture et modification réservées aux administrateurs', async () => {
      const subject = `Base ${marker}`;
      await send(subject);
      async function asUser(userId: string, sql: string, params: unknown[]) {
        await runtime.query('BEGIN');
        try {
          await runtime.query("SELECT set_config('app.user_id', $1, true)", [
            userId,
          ]);
          return await runtime.query(sql, params);
        } finally {
          await runtime.query('ROLLBACK');
        }
      }
      const visible = 'SELECT id FROM app.contact_messages WHERE subject = $1';
      expect((await asUser(admin.id, visible, [subject])).rowCount).toBe(1);
      expect((await asUser(member.id, visible, [subject])).rowCount).toBe(0);
      expect((await asUser('', visible, [subject])).rowCount).toBe(0);
      const update =
        'UPDATE app.contact_messages SET handled_at = now(), handled_by_id = $2 WHERE subject = $1';
      expect(
        (await asUser(member.id, update, [subject, member.id])).rowCount,
      ).toBe(0);
      // Un dépôt ne peut pas se présenter comme déjà traité
      await expect(
        asUser(
          '',
          `INSERT INTO app.contact_messages (name, email, subject, message, handled_at, handled_by_id)
           VALUES ('x', 'x@example.com', 'x', 'xxxxxxxxxx', now(), $1)`,
          [member.id],
        ),
      ).rejects.toThrow(/row-level security/);
      await expect(
        asUser('', 'DELETE FROM app.contact_messages WHERE subject = $1', [
          subject,
        ]),
      ).rejects.toThrow(/permission denied/);
    });
  },
);
