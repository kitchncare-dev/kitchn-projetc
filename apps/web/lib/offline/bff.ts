// Lectures du navigateur par le BFF (ADR 0013, section 2) : un gestionnaire de route GET par ressource,
// sous /bff, qui relaie l'appel à l'API avec le jeton du cookie. Le navigateur ne voit jamais le jeton.

/** La session n'est plus valable : la personne doit se reconnecter. */
export class SessionLostError extends Error {
  constructor() {
    super("Session expirée");
    this.name = "SessionLostError";
  }
}

/** Réponse d'erreur des routes /bff : même forme que l'API (`detail`, `code`). */
export type BffError = { detail: string; code: string };

export async function bffGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const response = await fetch(path, {
    signal,
    credentials: "same-origin",
    headers: { accept: "application/json" },
    cache: "no-store",
  });
  if (response.status === 401) throw new SessionLostError();
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as BffError | null;
    throw new Error(body?.detail ?? "Données indisponibles");
  }
  return (await response.json()) as T;
}
