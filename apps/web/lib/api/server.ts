import "server-only";

// Client de l'API, côté serveur uniquement (ADR 0004) : l'adresse vient de API_URL,
// jamais exposée au navigateur.

/** Format d'erreur unique de l'API (docs/architecture/api.md). */
export type ApiErrorBody = {
  detail?: string;
  code?: string;
};

export class ApiUnavailableError extends Error {
  constructor(cause?: unknown) {
    super("API injoignable", { cause });
    this.name = "ApiUnavailableError";
  }
}

function apiBaseUrl(): string {
  const base = process.env.API_URL;
  if (!base) throw new ApiUnavailableError("API_URL n'est pas défini");
  return base.replace(/\/+$/, "");
}

/** Appelle l'API ; lève ApiUnavailableError si elle ne répond pas (réseau, délai dépassé). */
export async function apiFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const headers = new Headers(init.headers);
  headers.set("accept", "application/json");
  if (init.body !== undefined && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  try {
    return await fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      headers,
      cache: "no-store",
      signal: init.signal ?? AbortSignal.timeout(10_000),
    });
  } catch (error) {
    throw new ApiUnavailableError(error);
  }
}

/** Lit le corps d'erreur de l'API sans jamais échouer. */
export async function readApiError(response: Response): Promise<ApiErrorBody> {
  try {
    const body: unknown = await response.json();
    if (body && typeof body === "object") {
      const { detail, code } = body as Record<string, unknown>;
      return {
        detail: typeof detail === "string" ? detail : undefined,
        code: typeof code === "string" ? code : undefined,
      };
    }
  } catch {
    // corps absent ou illisible
  }
  return {};
}
