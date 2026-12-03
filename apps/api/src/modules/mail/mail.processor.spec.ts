import { UnrecoverableError } from 'bullmq';
import { MailDeliveryError, type Mailer } from './mailer.js';
import { processMailJob } from './mail.processor.js';

const job = {
  data: { to: 'a@b.fr', subject: 's', text: 't', html: 'h', category: 'c' },
};

describe('processMailJob', () => {
  it('refus définitif du fournisseur : pas de nouvel essai', async () => {
    const mailer = {
      send: vi.fn().mockRejectedValue(new MailDeliveryError('HTTP 400', false)),
    } as unknown as Mailer;
    await expect(processMailJob(mailer, job)).rejects.toBeInstanceOf(
      UnrecoverableError,
    );
  });

  it('erreur passagère : renvoyée telle quelle (BullMQ retente)', async () => {
    const error = new MailDeliveryError('HTTP 503', true);
    const mailer = {
      send: vi.fn().mockRejectedValue(error),
    } as unknown as Mailer;
    await expect(processMailJob(mailer, job)).rejects.toBe(error);
  });
});
