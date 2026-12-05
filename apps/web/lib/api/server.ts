import "server-only";

// Client de l'API, côté serveur uniquement (ADR 0004) : l'adresse vient de API_URL,
// jamais exposée au navigateur.

/** Format d'erreur unique de l'API (docs/architecture/api.md). */
export type ApiErrorBody = {
  detail?: string;
  code?: string;
  /** Erreurs de validation (422 `validation_error`) : un élément par champ refusé. */
  errors?: { field: string; messages: string[] }[];
};

export type ApiFetchInit = RequestInit & {
  /** Jeton d'accès de l'utilisateur, envoyé en `Authorization: Bearer`. */
  accessToken?: string;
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
export async function apiFetch(
  path: string,
  init: ApiFetchInit = {},
): Promise<Response> {
  const { accessToken, ...requestInit } = init;
  const headers = new Headers(requestInit.headers);
  if (accessToken) headers.set("authorization", `Bearer ${accessToken}`);
  headers.set("accept", "application/json");
  // JSON par défaut ; un FormData (envoi de fichier) garde le type multipart choisi par fetch.
  if (typeof requestInit.body === "string" && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }
  try {
    return await fetch(`${apiBaseUrl()}${path}`, {
      ...requestInit,
      headers,
      cache: "no-store",
      signal: requestInit.signal ?? AbortSignal.timeout(10_000),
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
      const { detail, code, errors } = body as Record<string, unknown>;
      return {
        detail: typeof detail === "string" ? detail : undefined,
        code: typeof code === "string" ? code : undefined,
        errors: Array.isArray(errors)
          ? errors.flatMap((item: unknown) => {
              if (!item || typeof item !== "object") return [];
              const { field, messages } = item as Record<string, unknown>;
              if (typeof field !== "string") return [];
              return [
                {
                  field,
                  messages: Array.isArray(messages) ? messages.map(String) : [],
                },
              ];
            })
          : undefined,
      };
    }
  } catch {
    // corps absent ou illisible
  }
  return {};
}
