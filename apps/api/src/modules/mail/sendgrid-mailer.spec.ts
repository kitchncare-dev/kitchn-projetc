import { MailDeliveryError } from './mailer.js';
import { SendGridMailer } from './sendgrid-mailer.js';

const MESSAGE = {
  to: 'jean@example.com',
  subject: 'Sujet',
  text: 'Texte',
  html: '<p>Texte</p>',
  category: 'password_reset',
};

const response = (status: number): typeof fetch & ReturnType<typeof vi.fn> =>
  vi.fn().mockResolvedValue({ ok: status < 300, status });

describe('SendGridMailer', () => {
  it('envoie par l’API v3, sans suivi des clics', async () => {
    const fetchImpl = response(202);
    await new SendGridMailer(
      'SG.clé',
      { email: 'no-reply@kitchn.fr', name: 'Kitchn' },
      fetchImpl,
    ).send(MESSAGE);
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit];
    expect(url).toBe('https://api.sendgrid.com/v3/mail/send');
    expect(init.headers).toMatchObject({ Authorization: 'Bearer SG.clé' });
    const body = JSON.parse(init.body as string) as Record<string, unknown>;
    expect(body).toMatchObject({
      personalizations: [{ to: [{ email: 'jean@example.com' }] }],
      from: { email: 'no-reply@kitchn.fr', name: 'Kitchn' },
      subject: 'Sujet',
      categories: ['password_reset'],
      tracking_settings: { click_tracking: { enable: false } },
    });
  });

  it('quota, erreur serveur ou réseau : à retenter ; refus : définitif', async () => {
    const mailer = (fetchImpl: typeof fetch) =>
      new SendGridMailer('k', { email: 'a@b.fr', name: 'K' }, fetchImpl);
    for (const [fetchImpl, retryable] of [
      [response(429), true],
      [response(503), true],
      [vi.fn().mockRejectedValue(new TypeError('fetch failed')), true],
      [response(400), false],
      [response(401), false],
      [response(403), false],
    ] as const) {
      const error = await mailer(fetchImpl)
        .send(MESSAGE)
        .catch((caught: unknown) => caught);
      expect(error).toBeInstanceOf(MailDeliveryError);
      expect((error as MailDeliveryError).retryable).toBe(retryable);
    }
  });
});
