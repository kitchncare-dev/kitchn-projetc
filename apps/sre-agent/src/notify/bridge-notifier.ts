import { GoogleAuth } from 'google-auth-library';

import type { Logger } from '../observability/logger.js';

// Envoi d'un message au propriétaire sur Telegram, par le pont Telegram (route POST /sre/notify du projet dev).
// L'agent ne détient aucun jeton Telegram : il s'authentifie auprès du pont avec un jeton d'identité Google de
// son compte de service, que le pont vérifie (audience, compte). Un échec d'envoi est journalisé, jamais bloquant.

export interface Notification {
  text: string;
  /** Boutons « Approuver » / « Refuser » reliés à ce jeton (action en attente d'approbation, L2). */
  approvalToken?: string;
}

export interface Notifier {
  notify(notification: Notification): Promise<void>;
}

export interface IdTokenPoster {
  post(url: string, body: unknown): Promise<number>;
}

/** POST JSON avec un jeton d'identité Google pour l'audience donnée. */
export class GoogleIdTokenPoster implements IdTokenPoster {
  private readonly auth = new GoogleAuth();

  constructor(
    private readonly audience: string,
    private readonly timeoutMs = 10_000,
  ) {}

  async post(url: string, body: unknown): Promise<number> {
    const client = await this.auth.getIdTokenClient(this.audience);
    const headers = await client.getRequestHeaders(url);
    const res = await fetch(url, {
      method: 'POST',
      headers: { authorization: headers.get('authorization') ?? '', 'content-type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(this.timeoutMs),
    });
    return res.status;
  }
}

export class BridgeNotifier implements Notifier {
  constructor(
    private readonly bridgeUrl: string,
    private readonly poster: IdTokenPoster,
    private readonly logger: Logger,
  ) {}

  async notify(notification: Notification): Promise<void> {
    try {
      const status = await this.poster.post(`${this.bridgeUrl.replace(/\/$/, '')}/sre/notify`, {
        text: notification.text,
        approval_token: notification.approvalToken ?? null,
      });
      if (status !== 200) this.logger.log('WARNING', 'notification_failed', { status });
    } catch (error) {
      this.logger.log('WARNING', 'notification_failed', {
        error: error instanceof Error ? error.message.slice(0, 200) : 'unknown',
      });
    }
  }
}
