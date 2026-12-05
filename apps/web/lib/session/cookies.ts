import "server-only";

import { cookies } from "next/headers";

// Jetons de session dans des cookies HttpOnly posés par Next.js (ADR 0004) :
// le navigateur ne les lit jamais, seul le serveur les transmet à l'API.

export const ACCESS_COOKIE = "kitchn_access";
export const REFRESH_COOKIE = "kitchn_refresh";

/** Durée de vie absolue d'une session côté API (ADR 0004). */
const SESSION_MAX_AGE_SECONDS = 30 * 24 * 60 * 60;

export type SessionTokens = {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
};

/** À appeler seulement depuis une action serveur ou un gestionnaire de route. */
export async function storeSessionTokens({ accessToken, refreshToken, expiresIn }: SessionTokens) {
  const store = await cookies();
  const base = { httpOnly: true, secure: true, sameSite: "lax", path: "/" } as const;
  store.set(ACCESS_COOKIE, accessToken, { ...base, maxAge: expiresIn });
  store.set(REFRESH_COOKIE, refreshToken, { ...base, maxAge: SESSION_MAX_AGE_SECONDS });
}

/** Jeton d'accès de la session en cours, s'il existe encore. */
export async function readAccessToken(): Promise<string | undefined> {
  return (await cookies()).get(ACCESS_COOKIE)?.value;
}
