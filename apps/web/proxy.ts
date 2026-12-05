import { NextResponse, type NextRequest } from "next/server";

import { apiFetch } from "@/lib/api/server";
import {
  ACCESS_COOKIE,
  REFRESH_COOKIE,
  requestNewTokens,
  sessionCookies,
} from "@/lib/session/cookies";

// Avant le rendu des pages concernées (docs/web/espaces.md) :
// 1. renouvelle la session si le jeton d'accès (10 min) a expiré mais pas le refresh token. Les pages ne
//    peuvent pas réécrire les cookies : c'est fait ici, sur la requête transmise et sur la réponse ;
// 2. « / » : une personne connectée va dans son espace ; sans session, l'accueil public (statique) ;
// 3. espaces : sans session, `/connexion?suite=…`.
// Pas sur les préchargements de liens : un même refresh token présenté deux fois révoque la session (API).

/** Accueil de l'espace d'une personne connectée, ou `null` pour rester sur l'accueil public. */
async function spaceHome(accessToken: string): Promise<string | null> {
  try {
    const response = await apiFetch("/v1/me/organizations?limit=100", {
      accessToken,
    });
    if (!response.ok) return null;
    const { items } = (await response.json()) as { items: { type: string }[] };
    // shortcut: seul l'espace technicien existe ; restaurateur (/demandes) et premiers pas (/bienvenue)
    // restent sur l'accueil public jusqu'à ce que leurs pages soient faites.
    return items.some((organization) => organization.type === "TECHNICIAN")
      ? "/technicien/dossier"
      : null;
  } catch {
    return null;
  }
}

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isHome = pathname === "/";
  const toLogin = () => {
    const url = new URL("/connexion", request.url);
    url.searchParams.set("suite", `${pathname}${search}`);
    return NextResponse.redirect(url);
  };

  let accessToken = request.cookies.get(ACCESS_COOKIE)?.value;
  const refreshToken = request.cookies.get(REFRESH_COOKIE)?.value;
  if (!accessToken && !refreshToken)
    return isHome ? NextResponse.next() : toLogin();

  let renewed: Parameters<typeof sessionCookies>[0] | null = null;
  if (!accessToken && refreshToken) {
    renewed = await requestNewTokens(refreshToken).catch(() => null);
    if (!renewed) {
      // Session refusée : cookies effacés, pour que l'accueil public reste accessible.
      const response = isHome ? NextResponse.next() : toLogin();
      response.cookies.delete(ACCESS_COOKIE);
      response.cookies.delete(REFRESH_COOKIE);
      return response;
    }
    accessToken = renewed.accessToken;
    request.cookies.set(ACCESS_COOKIE, renewed.accessToken);
    request.cookies.set(REFRESH_COOKIE, renewed.refreshToken);
  }

  let response: NextResponse;
  if (isHome) {
    const home = accessToken ? await spaceHome(accessToken) : null;
    response = home
      ? NextResponse.redirect(new URL(home, request.url))
      : NextResponse.next();
  } else {
    // Les pages lisent les nouveaux jetons dans la requête transmise.
    response = NextResponse.next({ request: { headers: request.headers } });
  }
  if (renewed)
    for (const [name, value, options] of sessionCookies(renewed))
      response.cookies.set(name, value, options);
  return response;
}

export const config = {
  matcher: [
    {
      source: "/",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/technicien/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
