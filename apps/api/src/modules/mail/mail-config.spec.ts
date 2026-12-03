import { resolveMailConfig } from './mail-config.js';
import { MailSettings } from './mail.module.js';

describe('resolveMailConfig', () => {
  const cloud = {
    ENV: 'prod',
    MAIL_FROM: 'no-reply@kitchn.fr',
    WEB_APP_URL: 'https://app.kitchn.fr/',
  };

  it('sur Cloud Run : adresse du front obligatoire ; sans clé, envoi désactivé ; avec clé, expéditeur obligatoire', () => {
    expect(resolveMailConfig(cloud)).toMatchObject({
      sendgridApiKey: null,
      onCloudRun: true,
      from: { email: 'no-reply@kitchn.fr', name: 'Kitchn' },
      webAppUrl: 'https://app.kitchn.fr',
    });
    expect(
      resolveMailConfig({ ENV: 'dev', WEB_APP_URL: 'https://app.kitchn.fr' }),
    ).toMatchObject({ sendgridApiKey: null, onCloudRun: true });
    expect(() => resolveMailConfig({ ENV: 'dev' })).toThrow(/WEB_APP_URL/);
    expect(() =>
      resolveMailConfig({
        ENV: 'dev',
        WEB_APP_URL: 'https://app.kitchn.fr',
        SENDGRID_API_KEY: 'SG.k',
      }),
    ).toThrow(/MAIL_FROM/);
  });

  it('en local : valeurs par défaut, sans clé', () => {
    expect(resolveMailConfig({})).toMatchObject({
      sendgridApiKey: null,
      onCloudRun: false,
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
