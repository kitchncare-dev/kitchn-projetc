import "server-only";

import { cookies, headers } from "next/headers";

import { browserHeaders } from "@/lib/api/browser-headers";
import { ApiUnavailableError, apiFetch } from "@/lib/api/server";

// Jetons de session dans des cookies HttpOnly posés par Next.js (ADR 0004) :
// le navigateur ne les lit jamais, seul le serveur les transmet à l'API.

export const ACCESS_COOKIE = "kitchn_access";
export const REFRESH_COOKIE = "kitchn_refresh";
/** Organisation active (docs/web/espaces.md) : un identifiant, revérifié à chaque requête contre `GET /v1/me/organizations`. */
export const ACTIVE_ORG_COOKIE = "kitchn_org";

/** Établissement sur lequel travaille le restaurateur : une préférence, revérifiée contre la liste de l'API. */
export const ACTIVE_ESTABLISHMENT_COOKIE = "kitchn_establishment";

/** Durée de vie absolue d'une session côté API (ADR 0004). */
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

/** À appeler seulement depuis une action serveur ou un gestionnaire de route. */
export async function storeSessionTokens(tokens: SessionTokens) {
  const store = await cookies();
  for (const [name, value, options] of sessionCookies(tokens))
    store.set(name, value, options);
}

const COOKIE_BASE = {
  httpOnly: true,
  secure: true,
  sameSite: "lax",
  path: "/",
} as const;

/** Les deux cookies de session et leurs options ; aussi utilisé par proxy.ts, qui écrit sur sa réponse. */
export function sessionCookies({
  accessToken,
  refreshToken,
  expiresIn,
}: SessionTokens) {
  return [
    [ACCESS_COOKIE, accessToken, { ...COOKIE_BASE, maxAge: expiresIn }],
    [
      REFRESH_COOKIE,
      refreshToken,
      { ...COOKIE_BASE, maxAge: SESSION_MAX_AGE_SECONDS },
    ],
  ] as const;
}

/** Cookie de l'organisation active ; posé seulement par une action serveur (« Ouvrir », « Rejoindre »). */
export async function storeActiveOrganization(organizationId: string) {
  (await cookies()).set(ACTIVE_ORG_COOKIE, organizationId, {
    ...COOKIE_BASE,
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

/** Cookie de l'établissement courant ; posé seulement par une action serveur (menu du profil). */
export async function storeActiveEstablishment(establishmentId: string) {
  (await cookies()).set(ACTIVE_ESTABLISHMENT_COOKIE, establishmentId, {
    ...COOKIE_BASE,
    maxAge: SESSION_MAX_AGE_SECONDS,
  });
}

/** Ferme la session côté navigateur (déconnexion, session refusée par l'API). Action serveur uniquement. */
export async function clearSessionCookies() {
  const store = await cookies();
  store.delete(ACCESS_COOKIE);
  store.delete(REFRESH_COOKIE);
  // La personne suivante sur cet appareil ne doit pas hériter de l'espace choisi.
  store.delete(ACTIVE_ORG_COOKIE);
  store.delete(ACTIVE_ESTABLISHMENT_COOKIE);
}

/**
 * Nouveaux jetons avec le refresh token (`POST /v1/auth/refresh`, rotation). `null` si l'API refuse
 * (session expirée, révoquée, jeton déjà utilisé) ; ApiUnavailableError si elle ne répond pas ou échoue (5xx) :
 * la session n'est alors pas abandonnée. Ne touche pas aux cookies. `incoming` : en-têtes reçus du navigateur.
 */
export async function requestNewTokens(
  refreshToken: string,
  incoming: Pick<Headers, "get">,
): Promise<SessionTokens | null> {
  const response = await apiFetch("/v1/auth/refresh", {
    method: "POST",
    headers: browserHeaders(incoming),
    body: JSON.stringify({ refresh_token: refreshToken }),
  });
  // 5xx ou limite de débit : passager, la session est gardée.
  if (response.status >= 500 || response.status === 429) throw new ApiUnavailableError(`refresh : ${response.status}`);
  if (!response.ok) return null;
  const body = (await response.json()) as {
    access_token?: unknown;
    refresh_token?: unknown;
    expires_in?: unknown;
  };
  if (
    typeof body.access_token !== "string" ||
    typeof body.refresh_token !== "string" ||
    typeof body.expires_in !== "number"
  ) {
    return null;
  }
  return {
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresIn: body.expires_in,
  };
}

/** Jeton d'accès de la session en cours, s'il existe encore. */
export async function readAccessToken(): Promise<string | undefined> {
  return (await cookies()).get(ACCESS_COOKIE)?.value;
}

/**
 * Jeton d'accès valable pour appeler l'API depuis une action serveur : celui du cookie,
 * ou, s'il a expiré (10 min), un nouveau obtenu avec le refresh token (`POST /v1/auth/refresh`,
 * jetons renouvelés et remplacés dans les cookies). `undefined` si la session est perdue.
 * À appeler seulement depuis une action serveur ou un gestionnaire de route (écriture des cookies).
 */
export async function getFreshAccessToken(): Promise<string | undefined> {
  const store = await cookies();
  const access = store.get(ACCESS_COOKIE)?.value;
  if (access) return access;
  const refresh = store.get(REFRESH_COOKIE)?.value;
  if (!refresh) return undefined;
  const tokens = await requestNewTokens(refresh, await headers());
  if (!tokens) return undefined;
  await storeSessionTokens(tokens);
  return tokens.accessToken;
}
