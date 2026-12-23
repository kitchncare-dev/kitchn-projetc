import { NextResponse, type NextRequest } from "next/server";

import { ApiUnavailableError } from "@/lib/api/server";
import {
  ACCESS_COOKIE,
  ACTIVE_ESTABLISHMENT_COOKIE,
  ACTIVE_ORG_COOKIE,
  REFRESH_COOKIE,
  requestNewTokens,
  sessionCookies,
} from "@/lib/session/cookies";
import { ADMIN_HOME, ADMIN_SECURITY, ADMIN_VERIFICATION, isPlatformUser } from "@/lib/admin/platform";
import { fetchMfaStatus, fetchPlatformAccess } from "@/lib/admin/platform-server";
import { spaceHome } from "@/lib/session/space-home";

// Avant le rendu des pages concernées (docs/web/espaces.md) :
// 1. renouvelle la session si le jeton d'accès (10 min) a expiré mais pas le refresh token. Les pages ne
//    peuvent pas réécrire les cookies : c'est fait ici, sur la requête transmise et sur la réponse ;
// 2. « / » : une personne connectée va dans son espace (organisation active), au choix d'un espace ou à
//    /bienvenue ; sans session, l'accueil public (statique) ;
// 3. espaces : sans session, `/connexion?suite=…` ;
// 4. `/admin…` : sans session ou sans rôle plateforme, la page 404 ordinaire (vrai statut 404 : on ne révèle
//    pas l'existence de l'administration) ; second facteur pas activé → /admin/securite, pas validé pour la
//    session → /admin/verification. L'API refuse de toute façon ses routes d'administration sans tout cela.
// Pas sur les préchargements de liens : un même refresh token présenté deux fois révoque la session (API).

export async function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  const isHome = pathname === "/";
  const isAdmin = pathname === ADMIN_HOME || pathname.startsWith(`${ADMIN_HOME}/`);
  // Adresse qui n'existe pas : Next.js y affiche app/not-found.tsx avec le statut 404.
  const hidden = () => NextResponse.rewrite(new URL("/_introuvable", request.url), { status: 404 });
  const toLogin = () => {
    if (isAdmin) return hidden();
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
    try {
      renewed = await requestNewTokens(refreshToken, request.headers);
    } catch (error) {
      // API indisponible : la session est gardée. L'accueil public s'affiche ; un espace affiche son erreur.
      if (error instanceof ApiUnavailableError) return NextResponse.next();
      throw error;
    }
    if (!renewed) {
      // Session refusée par l'API : cookies effacés, pour que l'accueil public reste accessible.
      const response = isHome ? NextResponse.next() : toLogin();
      response.cookies.delete(ACCESS_COOKIE);
      response.cookies.delete(REFRESH_COOKIE);
      response.cookies.delete(ACTIVE_ORG_COOKIE);
      response.cookies.delete(ACTIVE_ESTABLISHMENT_COOKIE);
      return response;
    }
    accessToken = renewed.accessToken;
    request.cookies.set(ACCESS_COOKIE, renewed.accessToken);
    request.cookies.set(REFRESH_COOKIE, renewed.refreshToken);
  }

  let response: NextResponse;
  if (isHome) {
    const home = accessToken ? await spaceHome(accessToken, request.cookies.get(ACTIVE_ORG_COOKIE)?.value) : null;
    response = home
      ? NextResponse.redirect(new URL(home, request.url))
      : NextResponse.next();
  } else if (isAdmin && accessToken) {
    response = await adminGate(request, accessToken, hidden);
  } else {
    // Les pages lisent les nouveaux jetons dans la requête transmise.
    response = NextResponse.next({ request: { headers: request.headers } });
  }
  if (renewed)
    for (const [name, value, options] of sessionCookies(renewed))
      response.cookies.set(name, value, options);
  return response;
}

/** Contrôle d'accès à /admin (voir l'en-tête). L'API injoignable laisse passer : la page affiche son erreur. */
async function adminGate(request: NextRequest, accessToken: string, hidden: () => NextResponse) {
  const { pathname, search } = request.nextUrl;
  const go = (path: string) => NextResponse.redirect(new URL(path, request.url));
  const pass = () => NextResponse.next({ request: { headers: request.headers } });
  try {
    const access = await fetchPlatformAccess(accessToken);
    if (!isPlatformUser(access)) return hidden();
    const mfa = await fetchMfaStatus(accessToken);
    if (!mfa) return hidden();
    if (!mfa.enabled) return pathname === ADMIN_SECURITY ? pass() : go(ADMIN_SECURITY);
    if (!mfa.session_verified)
      return pathname === ADMIN_VERIFICATION
        ? pass()
        : go(`${ADMIN_VERIFICATION}?suite=${encodeURIComponent(`${pathname}${search}`)}`);
    return pathname === ADMIN_VERIFICATION ? go(ADMIN_HOME) : pass();
  } catch (error) {
    if (error instanceof ApiUnavailableError) return pass();
    throw error;
  }
}

// Valeur statique exigée par Next.js : pas de construction par code.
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
      source: "/accueil",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/planning",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/pieces",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/finances",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/demandes/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/equipements/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/notifications",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/compte/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/admin",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/admin/:path*",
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
    {
      source: "/bienvenue/:path*",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
    {
      source: "/choisir-un-espace",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
