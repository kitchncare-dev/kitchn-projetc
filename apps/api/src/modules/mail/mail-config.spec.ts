import { resolveMailConfig } from './mail-config.js';
import { MailSettings } from './mail.module.js';

describe('resolveMailConfig', () => {
  const cloud = {
    ENV: 'prod',
    MAIL_FROM: 'no-reply@kitchn.fr',
    WEB_APP_URL: 'https://app.kitchn.fr/',
  };

  it('sur Cloud Run : expéditeur et adresse du front obligatoires ; clé exigée par le worker seul', () => {
    expect(resolveMailConfig(cloud)).toMatchObject({
      sendgridApiKey: null,
      from: { email: 'no-reply@kitchn.fr', name: 'Kitchn' },
      webAppUrl: 'https://app.kitchn.fr',
    });
    expect(() => resolveMailConfig(cloud, true)).toThrow(/SENDGRID_API_KEY/);
    expect(() => resolveMailConfig({ ENV: 'dev' })).toThrow(
      /MAIL_FROM, WEB_APP_URL/,
    );
  });

  it('en local : valeurs par défaut, sans clé', () => {
    expect(resolveMailConfig({})).toMatchObject({
      sendgridApiKey: null,
      webAppUrl: 'http://localhost:3000',
    });
  });

  it('construit les liens vers le front', () => {
    const settings = new MailSettings(resolveMailConfig(cloud));
    expect(settings.link('/verify-email', { token: 'a b' })).toBe(
      'https://app.kitchn.fr/verify-email?token=a+b',
    );
  });
});
