import { GoogleAuth } from 'google-auth-library';

// Appels REST aux API Google Cloud avec l'identité du service (sre-agent-sa), sans bibliothèque par API :
// lecture (Monitoring, Logging, Cloud Run, Cloud SQL Admin) et appel du modèle (Vertex AI).

export interface GcpHttp {
  get(url: string, signal: AbortSignal): Promise<unknown>;
  post(url: string, body: unknown, signal: AbortSignal): Promise<unknown>;
}

export class GcpHttpError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export class GoogleGcpHttp implements GcpHttp {
  private readonly auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/cloud-platform'] });

  get(url: string, signal: AbortSignal): Promise<unknown> {
    return this.request('GET', url, undefined, signal);
  }

  post(url: string, body: unknown, signal: AbortSignal): Promise<unknown> {
    return this.request('POST', url, body, signal);
  }

  private async request(method: string, url: string, body: unknown, signal: AbortSignal): Promise<unknown> {
    const token = await this.auth.getAccessToken();
    const res = await fetch(url, {
      method,
      signal,
      headers: {
        authorization: `Bearer ${token ?? ''}`,
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
    if (!res.ok) {
      throw new GcpHttpError(res.status, httpErrorMessage(res.status, await googleStatus(res), method, url));
    }
    return (await res.json()) as unknown;
  }
}

/**
 * Message d'erreur court, code HTTP en tête (les raisons sont tronquées dans les journaux). Seul le statut
 * symbolique de Google est repris du corps (PERMISSION_DENIED, RESOURCE_EXHAUSTED…), jamais son texte libre.
 */
export function httpErrorMessage(status: number, google: string | null, method: string, url: string): string {
  return `HTTP ${status}${google ? ` ${google}` : ''} ${method} ${new URL(url).pathname}`;
}

async function googleStatus(res: Response): Promise<string | null> {
  try {
    const body = (await res.json()) as { error?: { status?: unknown } };
    const status = body.error?.status;
    return typeof status === 'string' && /^[A-Z_]{3,40}$/.test(status) ? status : null;
  } catch {
    return null;
  }
}
