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

/**
 * Fichier stocké (photo, PDF) : l'API donne un lien temporaire signé (5 minutes) ; le BFF lit le fichier et le
 * renvoie lui-même, au lieu d'y rediriger le navigateur. L'adresse du stockage n'apparaît jamais (le lecteur de
 * médias affiche tout dans le site).
 * `immutable` : seulement pour une adresse qui désigne un fichier précis par son identifiant (pièce jointe, photo
 * d'intervention ou de message, document d'équipement) : ce fichier ne change jamais, il est gardé 5 minutes en
 * cache privé (navigateur seulement), et un aller-retour dans le lecteur ne le télécharge pas une seconde fois.
 * Exception à la règle « jamais mise en cache HTTP ». Les autres (photo de profil, photo d'accès : même adresse
 * après un remplacement ; justificatifs : sensibles) restent sans cache.
 */
export async function relayStoredFile(
  url: string,
  notFound: string,
  options: { immutable?: boolean } = {},
): Promise<Response> {
  if (!/^https:\/\//.test(url)) return bffError(404, notFound, "not_found");
  let upstream: Response;
  try {
    upstream = await fetch(url, { cache: "no-store" });
  } catch {
    return bffError(503, "Le fichier n’a pas pu être chargé. Réessayez dans un instant.", "unavailable");
  }
  if (!upstream.ok || !upstream.body) return bffError(404, notFound, "not_found");
  const headers = new Headers({
    "cache-control": options.immutable ? "private, max-age=300" : NO_STORE["cache-control"],
    "x-content-type-options": "nosniff",
  });
  for (const name of ["content-type", "content-length", "content-disposition"]) {
    const value = upstream.headers.get(name);
    if (value) headers.set(name, value);
  }
  return new Response(upstream.body, { status: 200, headers });
}

/**
 * Fichier que l'API refuse de donner. L'antivirus (ADR 0028) a sa réponse, que le lecteur de médias affiche : analyse
 * en cours (409) ou fichier bloqué (410). Tout autre refus est « introuvable », sans dire pourquoi.
 */
export async function fileRefusal(response: Response, notFound: string): Promise<Response> {
  const code = await errorCode(response);
  if (code === "file_scan_pending")
    return bffError(409, "Analyse antivirus en cours : ce fichier sera visible dans quelques minutes.", code);
  if (code === "file_infected")
    return bffError(410, "Ce fichier a été bloqué par l’antivirus : il ne peut pas être ouvert.", code);
  if (response.status === 409) return bffError(409, "Vidéo en préparation ou illisible", "media_unavailable");
  if (response.status === 410) return bffError(410, "Média effacé", "media_expired");
  return bffError(404, notFound, "not_found");
}

async function errorCode(response: Response): Promise<string | null> {
  try {
    return ((await response.json()) as { code?: string } | null)?.code ?? null;
  } catch {
    return null;
  }
}

/**
 * Média d'une demande ou d'un message (photo, document, vidéo et son aperçu) : lien temporaire demandé à l'API
 * (`apiPath`, chemin de téléchargement déjà vérifié), puis :
 * - vidéo (`?video=1`, ADR 0026) : redirection vers le lien signé (une heure). Le lecteur vidéo du navigateur lit par
 *   plages (avance rapide) directement au stockage ; relayer 100 Mo par le BFF serait lent et coûteux. L'adresse
 *   n'apparaît pas à l'écran (attribut src d'une balise vidéo) ;
 * - aperçu d'une vidéo (`?variant=poster`), photo, document : relayé par le BFF (voir relayStoredFile).
 * Vidéo encore en conversion ou en échec : 409, que l'écran présente sans requête suivante.
 */
export async function storedMediaResponse(
  request: Request,
  apiPath: string,
  accessToken: string,
  apiFetchFn: (path: string, init: { accessToken: string }) => Promise<Response>,
  notFound: string,
): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const poster = query.get("variant") === "poster";
  const response = await apiFetchFn(poster ? `${apiPath}?variant=poster` : apiPath, { accessToken });
  if (response.status === 401) return sessionLost();
  if (!response.ok) return fileRefusal(response, notFound);
  const { url } = (await response.json()) as { url: string };
  if (query.get("video") === "1" && !poster) {
    if (!/^https:\/\//.test(url)) return bffError(404, notFound, "not_found");
    return new Response(null, {
      status: 302,
      headers: { location: url, "cache-control": "private, max-age=300", "referrer-policy": "no-referrer" },
    });
  }
  return relayStoredFile(url, notFound, { immutable: true });
}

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
