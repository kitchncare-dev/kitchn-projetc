import { Logger } from '@nestjs/common';

export interface MailConfig {
  /** null : SendGrid non configuré (local, test, CI ; sur Cloud Run : envoi désactivé) */
  sendgridApiKey: string | null;
  /** Sur Cloud Run (ENV = dev ou prod) : sans clé, les e-mails sont abandonnés au lieu d'être gardés en mémoire */
  onCloudRun: boolean;
  from: { email: string; name: string };
  /** Adresse publique du front, pour les liens des e-mails (sans « / » final) */
  webAppUrl: string;
}

const LOCAL_WEB_APP_URL = 'http://localhost:3000';

/**
 * Configuration des e-mails (ADR 0010) : SENDGRID_API_KEY (secret), MAIL_FROM (adresse d'expéditeur vérifiée
 * chez SendGrid), MAIL_FROM_NAME, WEB_APP_URL (liens vers le front), posées par Terraform.
 * Sur Cloud Run (ENV = dev ou prod), WEB_APP_URL est obligatoire. Tant que le domaine d'expédition n'existe pas,
 * SendGrid n'est pas configuré : sans clé, l'envoi est désactivé ; avec une clé, MAIL_FROM devient obligatoire.
 */
export function resolveMailConfig(
  env: NodeJS.ProcessEnv = process.env,
): MailConfig {
  const onCloudRun = env.ENV === 'dev' || env.ENV === 'prod';
  const apiKey = env.SENDGRID_API_KEY?.trim() || null;
  const from = env.MAIL_FROM?.trim();
  const webAppUrl = env.WEB_APP_URL?.trim().replace(/\/+$/, '');
  if (onCloudRun) {
    const missing = [
      !webAppUrl && 'WEB_APP_URL',
      apiKey && !from && 'MAIL_FROM',
    ].filter(Boolean);
    if (missing.length > 0)
      throw new Error(
        `${missing.join(', ')} obligatoire(s) sur Cloud Run (Terraform, ADR 0010).`,
      );
    if (!apiKey)
      new Logger('MailConfig').warn(
        "SENDGRID_API_KEY absente : envoi d'e-mails désactivé (domaine d'expédition à venir, ADR 0010).",
      );
  } else if (!apiKey) {
    new Logger('MailConfig').warn(
      'SENDGRID_API_KEY absente : e-mails gardés en mémoire (local, test ou CI uniquement).',
    );
  }
  return {
    sendgridApiKey: apiKey,
    onCloudRun,
    from: {
      email: from || 'no-reply@localhost',
      name: env.MAIL_FROM_NAME?.trim() || 'Kitchn',
    },
    webAppUrl: webAppUrl || LOCAL_WEB_APP_URL,
  };
}
