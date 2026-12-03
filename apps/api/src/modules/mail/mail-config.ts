import { Logger } from '@nestjs/common';

export interface MailConfig {
  /** null : SendGrid non configuré (local, test, CI) */
  sendgridApiKey: string | null;
  from: { email: string; name: string };
  /** Adresse publique du front, pour les liens des e-mails (sans « / » final) */
  webAppUrl: string;
}

const LOCAL_WEB_APP_URL = 'http://localhost:3000';

/**
 * Configuration des e-mails (ADR 0010) : SENDGRID_API_KEY (secret), MAIL_FROM (adresse d'expéditeur vérifiée
 * chez SendGrid), MAIL_FROM_NAME, WEB_APP_URL (liens vers le front), posées par Terraform.
 * Sur Cloud Run (ENV = dev ou prod), MAIL_FROM et WEB_APP_URL sont obligatoires ; la clé n'est exigée que par
 * le worker (requireApiKey), seul à envoyer.
 */
export function resolveMailConfig(
  env: NodeJS.ProcessEnv = process.env,
  requireApiKey = false,
): MailConfig {
  const onCloudRun = env.ENV === 'dev' || env.ENV === 'prod';
  const apiKey = env.SENDGRID_API_KEY?.trim() || null;
  const from = env.MAIL_FROM?.trim();
  const webAppUrl = env.WEB_APP_URL?.trim().replace(/\/+$/, '');
  if (onCloudRun) {
    const missing = [
      !from && 'MAIL_FROM',
      !webAppUrl && 'WEB_APP_URL',
      requireApiKey && !apiKey && 'SENDGRID_API_KEY',
    ].filter(Boolean);
    if (missing.length > 0)
      throw new Error(
        `${missing.join(', ')} obligatoire(s) sur Cloud Run (Terraform, ADR 0010).`,
      );
  } else if (!apiKey) {
    new Logger('MailConfig').warn(
      'SENDGRID_API_KEY absente : e-mails gardés en mémoire (local, test ou CI uniquement).',
    );
  }
  return {
    sendgridApiKey: apiKey,
    from: {
      email: from || 'no-reply@localhost',
      name: env.MAIL_FROM_NAME?.trim() || 'Kitchn',
    },
    webAppUrl: webAppUrl || LOCAL_WEB_APP_URL,
  };
}
