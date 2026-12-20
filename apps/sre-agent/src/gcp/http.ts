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
      // Pas de corps de réponse dans l'erreur : il peut contenir des détails inutiles dans les journaux
      throw new GcpHttpError(res.status, `${method} ${new URL(url).pathname} : ${res.status}`);
    }
    return (await res.json()) as unknown;
  }
}
