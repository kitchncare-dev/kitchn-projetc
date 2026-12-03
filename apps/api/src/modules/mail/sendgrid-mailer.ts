import { Mailer, MailDeliveryError, type MailMessage } from './mailer.js';

const ENDPOINT = 'https://api.sendgrid.com/v3/mail/send';
const TIMEOUT_MS = 10_000;

type Fetch = typeof fetch;

/**
 * SendGrid, API v3 « mail/send » (ADR 0010), sans bibliothèque : un seul appel HTTPS.
 * Clé dans SENDGRID_API_KEY (secret, Terraform), jamais journalisée. Suivi des clics désactivé : les liens
 * à jeton (réinitialisation, vérification) ne passent pas par un domaine de redirection tiers.
 */
export class SendGridMailer extends Mailer {
  constructor(
    private readonly apiKey: string,
    private readonly from: { email: string; name: string },
    private readonly fetchImpl: Fetch = fetch,
  ) {
    super();
  }

  async send(message: MailMessage): Promise<void> {
    let response: Response;
    try {
      response = await this.fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          personalizations: [{ to: [{ email: message.to }] }],
          from: this.from,
          subject: message.subject,
          content: [
            { type: 'text/plain', value: message.text },
            { type: 'text/html', value: message.html },
          ],
          categories: [message.category],
          tracking_settings: {
            click_tracking: { enable: false, enable_text: false },
            open_tracking: { enable: false },
          },
        }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      throw new MailDeliveryError(
        error instanceof Error ? error.name : 'erreur réseau',
        true,
      );
    }
    if (response.ok) return;
    // 429 (quota) et 5xx : à retenter ; 4xx (adresse refusée, expéditeur non vérifié, clé invalide) : non
    const retryable = response.status === 429 || response.status >= 500;
    throw new MailDeliveryError(`HTTP ${response.status}`, retryable);
  }
}
