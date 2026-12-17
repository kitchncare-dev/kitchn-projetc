import "server-only";

import { ApiUnavailableError } from "@/lib/api/server";
import { getSessionContext, type SessionContext } from "@/lib/session/context";
import { getFreshAccessToken } from "@/lib/session/cookies";
import { customerOrganization } from "@/lib/session/organizations";

// Gestionnaires de route /bff (ADR 0013, section 2) : lecture relayée à l'API avec le
// jeton du cookie, jamais mise en cache HTTP. L'organisation vient de la session, jamais d'un paramètre.

export const NO_STORE = { "cache-control": "private, no-store" };

export function bffError(status: number, detail: string, code: string) {
  return Response.json({ detail, code }, { status, headers: NO_STORE });
}

export const sessionLost = () => bffError(401, "Session expirée", "session_lost");

/** Données en JSON ; un fichier déjà produit par l'API (export CSV) est relayé tel quel, sans être lu en mémoire. */
function relay(data: unknown): Response {
  if (!(data instanceof Response)) return Response.json(data, { headers: NO_STORE });
  const headers = new Headers(NO_STORE);
  for (const name of ["content-type", "content-disposition"]) {
    const value = data.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(data.body, { status: 200, headers });
}

export type CustomerOrganization = NonNullable<ReturnType<typeof customerOrganization>>;

/**
 * Lecture pour l'utilisateur connecté. `permission` : droit exigé dans l'organisation cliente (sinon 403) ;
 * `read` renvoie les données, ou `null` si l'API a répondu 401.
 */
export async function bffRead<T>(
  permission: string | null,
  read: (session: SessionContext, organization: CustomerOrganization) => Promise<T | null>,
): Promise<Response> {
  try {
    // Renouvelle la session si le jeton d'accès a expiré (le gestionnaire de route peut écrire les cookies).
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const session = await getSessionContext();
    if (!session) return sessionLost();
    const organization = customerOrganization(session);
    if (!organization) return bffError(404, "Aucune organisation cliente", "not_found");
    if (permission && !organization.permissions.includes(permission))
      return bffError(403, "Votre rôle ne donne pas accès à ces données.", "forbidden");
    const data = await read(session, organization);
    if (data === null) return sessionLost();
    return relay(data);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError)
      return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}

/**
 * Lecture des données propres à l'utilisateur connecté (routes `/v1/me/…` de l'API : notifications, espace
 * technicien), quel que soit son espace. L'API limite elle-même la lecture à l'utilisateur.
 */
export async function bffSessionRead<T>(read: (session: SessionContext) => Promise<T | null>): Promise<Response> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return sessionLost();
    const session = await getSessionContext();
    if (!session) return sessionLost();
    const data = await read(session);
    if (data === null) return sessionLost();
    return relay(data);
  } catch (cause) {
    if (cause instanceof ApiUnavailableError)
      return bffError(503, "Le service ne répond pas pour le moment.", "unavailable");
    throw cause;
  }
}
