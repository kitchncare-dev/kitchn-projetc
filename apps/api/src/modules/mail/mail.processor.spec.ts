import { UnrecoverableError } from 'bullmq';
import { OutboxUnreadableError } from './mail-outbox.js';
import { MailDeliveryError, type Mailer } from './mailer.js';
import { nextAttemptDelayMs, processMailJob } from './mail.processor.js';

const message = {
  to: 'a@b.fr',
  subject: 's',
  text: 't',
  html: 'h',
  category: 'c',
};
const now = new Date('2026-12-19T10:00:00Z');

function outboxFake(pending = true) {
  return {
    load: vi.fn().mockResolvedValue(pending ? { message, attempts: 0 } : null),
    markSent: vi.fn().mockResolvedValue(undefined),
    markRetry: vi.fn().mockResolvedValue(undefined),
    markFailed: vi.fn().mockResolvedValue(undefined),
  };
}
const outboxJob = (attemptsMade = 0) => ({
  data: { outboxId: 'id-1' },
  attemptsMade,
  opts: { attempts: 8 },
});
const mailerRejecting = (error: Error) =>
  ({ send: vi.fn().mockRejectedValue(error) }) as unknown as Mailer;

describe('processMailJob, boîte d’envoi', () => {
  it('envoie l’e-mail relu en base puis le marque envoyé', async () => {
    const mailer = { send: vi.fn().mockResolvedValue(undefined) };
    const outbox = outboxFake();
    await processMailJob(mailer as unknown as Mailer, outbox, outboxJob());
    expect(mailer.send).toHaveBeenCalledWith(message);
    expect(outbox.markSent).toHaveBeenCalledWith('id-1');
  });

  it('ignore un e-mail déjà envoyé (tâche remise en file en double)', async () => {
    const mailer = { send: vi.fn() };
    await processMailJob(
      mailer as unknown as Mailer,
      outboxFake(false),
      outboxJob(),
    );
    expect(mailer.send).not.toHaveBeenCalled();
  });

  it('erreur passagère : note l’essai suivant attendu, BullMQ retente', async () => {
    const error = new MailDeliveryError('HTTP 503', true);
    const outbox = outboxFake();
    await expect(
      processMailJob(mailerRejecting(error), outbox, outboxJob(2), () => now),
    ).rejects.toBe(error);
    expect(outbox.markRetry).toHaveBeenCalledWith(
      'id-1',
      new Date(now.getTime() + 120_000),
      expect.stringContaining('HTTP 503'),
    );
  });

  it('refus définitif ou dernier essai : échec définitif, contenu effacé', async () => {
    const outbox = outboxFake();
    await expect(
      processMailJob(
        mailerRejecting(new MailDeliveryError('HTTP 400', false)),
        outbox,
        outboxJob(),
      ),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    const last = outboxFake();
    await expect(
      processMailJob(
        mailerRejecting(new MailDeliveryError('HTTP 503', true)),
        last,
        outboxJob(7),
      ),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(outbox.markFailed).toHaveBeenCalled();
    expect(last.markFailed).toHaveBeenCalled();
  });

  it('contenu illisible (clé changée) : échec définitif sans nouvel essai', async () => {
    const outbox = outboxFake();
    outbox.load.mockRejectedValue(new OutboxUnreadableError());
    await expect(
      processMailJob(
        { send: vi.fn() } as unknown as Mailer,
        outbox,
        outboxJob(),
      ),
    ).rejects.toBeInstanceOf(UnrecoverableError);
    expect(outbox.markFailed).toHaveBeenCalledWith('id-1', 'contenu illisible');
  });

  it('base injoignable : erreur renvoyée telle quelle, BullMQ retente', async () => {
    const outbox = outboxFake();
    const error = new Error('connection refused');
    outbox.load.mockRejectedValue(error);
    await expect(
      processMailJob(
        { send: vi.fn() } as unknown as Mailer,
        outbox,
        outboxJob(),
      ),
    ).rejects.toBe(error);
    expect(outbox.markFailed).not.toHaveBeenCalled();
  });

  it('délais exponentiels : 30 s, 1 min, 2 min', () => {
    expect([1, 2, 3].map(nextAttemptDelayMs)).toEqual([
      30_000, 60_000, 120_000,
    ]);
  });
});

describe('processMailJob, tâche d’avant la boîte d’envoi', () => {
  const legacy = { data: message, attemptsMade: 0, opts: {} };

  it('envoie l’e-mail porté par la tâche', async () => {
    const mailer = { send: vi.fn().mockResolvedValue(undefined) };
    const outbox = outboxFake();
    await processMailJob(mailer as unknown as Mailer, outbox, legacy);
    expect(mailer.send).toHaveBeenCalledWith(message);
    expect(outbox.load).not.toHaveBeenCalled();
  });

  it('refus définitif du fournisseur : pas de nouvel essai', async () => {
    await expect(
      processMailJob(
        mailerRejecting(new MailDeliveryError('HTTP 400', false)),
        outboxFake(),
        legacy,
      ),
    ).rejects.toBeInstanceOf(UnrecoverableError);
  });
});
