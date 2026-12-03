import { DisabledMailer } from './disabled-mailer.js';

describe('DisabledMailer', () => {
  it('abandonne l’e-mail sans erreur', async () => {
    await expect(
      new DisabledMailer().send({
        to: 'jean@example.com',
        subject: 'Sujet',
        text: 'Texte',
        html: '<p>Texte</p>',
        category: 'password_reset',
      }),
    ).resolves.toBeUndefined();
  });
});
