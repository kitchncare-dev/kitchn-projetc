import pg from 'pg';
import {
  createPrismaClient,
  PrismaService,
} from '../src/core/database/prisma.service.js';
import { MailOutbox } from '../src/modules/mail/mail-outbox.js';
import type { MailMessage } from '../src/modules/mail/mailer.js';
import { OutboxCipher } from '../src/modules/mail/outbox-crypto.js';

/**
 * Boîte d'envoi des e-mails (ADR 0024) sur la base de test, avec les droits réels de l'API (rôle e2e_runtime,
 * membre de app_runtime : pas de DELETE).
 */
describe.skipIf(!process.env.E2E_HAS_DATABASE)(
  'Boîte d’envoi des e-mails (e2e)',
  () => {
    let prisma: PrismaService;
    let owner: pg.Client;
    let outbox: MailOutbox;
    const message: MailMessage = {
      to: 'outbox-e2e@example.test',
      subject: 'Réinitialisation',
      text: 'Lien : https://exemple.test/r?token=secret-123',
      html: '<p>Lien</p>',
      category: 'password_reset',
    };

    beforeAll(async () => {
      prisma = new PrismaService(
        await createPrismaClient({ DATABASE_URL: process.env.DATABASE_URL }),
      );
      outbox = new MailOutbox(prisma, new OutboxCipher('k'.repeat(40)));
      const ownerUrl = new URL(process.env.E2E_OWNER_DATABASE_URL!);
      ownerUrl.searchParams.delete('schema');
      owner = new pg.Client({ connectionString: ownerUrl.toString() });
      await owner.connect();
    });

    afterAll(async () => {
      await prisma.onModuleDestroy();
      await owner.end();
    });

    async function row(id: string) {
      const { rows } = await owner.query<{
        status: string;
        payload: string | null;
        attempts: number;
        category: string;
      }>(
        'SELECT status, payload, attempts, category FROM app.outbound_emails WHERE id = $1',
        [id],
      );
      return rows[0];
    }

    it('chiffre le contenu : ni adresse ni jeton en clair dans la base', async () => {
      const id = await outbox.create(message);
      const stored = await row(id);
      expect(stored).toMatchObject({ status: 'PENDING', attempts: 0 });
      expect(stored?.payload).not.toContain('outbox-e2e');
      expect(stored?.payload).not.toContain('secret-123');
      expect((await outbox.load(id))?.message).toEqual(message);
    });

    it('efface le contenu à l’envoi ; un e-mail envoyé n’est plus relu', async () => {
      const id = await outbox.create(message);
      await outbox.markSent(id);
      expect(await row(id)).toMatchObject({
        status: 'SENT',
        payload: null,
        attempts: 1,
      });
      expect(await outbox.load(id)).toBeNull();
    });

    it('efface le contenu à l’échec définitif', async () => {
      const id = await outbox.create(message);
      await outbox.markFailed(id, 'HTTP 400');
      expect(await row(id)).toMatchObject({ status: 'FAILED', payload: null });
    });

    it('la base refuse un e-mail terminé qui garderait son contenu', async () => {
      const id = await outbox.create(message);
      await expect(
        owner.query(
          "UPDATE app.outbound_emails SET status = 'FAILED' WHERE id = $1",
          [id],
        ),
      ).rejects.toThrow(/outbound_emails_payload_cleared_check/);
    });

    it('remet en file les e-mails en retard de plus de 5 minutes, une seule fois', async () => {
      const late = await outbox.create(message);
      const recent = await outbox.create(message);
      await owner.query(
        "UPDATE app.outbound_emails SET next_attempt_at = now() - interval '6 minutes' WHERE id = $1",
        [late],
      );
      const claimed = await outbox.claimStale();
      expect(claimed).toContain(late);
      expect(claimed).not.toContain(recent);
      expect(await outbox.claimStale()).not.toContain(late);
    });

    it('purge les e-mails terminés depuis 7 jours, sans droit DELETE pour l’API', async () => {
      const old = await outbox.create(message);
      const pending = await outbox.create(message);
      await outbox.markSent(old);
      await owner.query(
        "UPDATE app.outbound_emails SET updated_at = now() - interval '8 days' WHERE id = ANY($1::uuid[])",
        [[old, pending]],
      );
      expect(await outbox.purge()).toBeGreaterThanOrEqual(1);
      expect(await row(old)).toBeUndefined();
      expect(await row(pending)).toBeDefined();
      await expect(
        prisma.client
          .$executeRaw`DELETE FROM app.outbound_emails WHERE id = ${pending}::uuid`,
      ).rejects.toThrow();
    });
  },
);
