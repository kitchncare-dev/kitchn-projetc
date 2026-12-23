"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { browserHeaders } from "@/lib/api/browser-headers";
import { ApiUnavailableError, apiFetch, readApiError } from "@/lib/api/server";
import { safeNextPath } from "@/lib/safe-redirect";
import { ACTIVE_ORG_COOKIE, storeSessionTokens } from "@/lib/session/cookies";
import { spaceHome } from "@/lib/session/space-home";

export type LoginState = {
  /** Message affiché au-dessus du formulaire ; vide si tout va bien. */
  error: string;
  /** Adresse saisie, remise dans le champ après une erreur. */
  email: string;
};

type LoginResponse = {
  access_token: string;
  refresh_token: string;
  expires_in: number;
};

function isLoginResponse(body: unknown): body is LoginResponse {
  if (!body || typeof body !== "object") return false;
  const value = body as Record<string, unknown>;
  return (
    typeof value.access_token === "string" &&
    typeof value.refresh_token === "string" &&
    typeof value.expires_in === "number"
  );
}

const MESSAGES = {
  missing: "Saisissez votre adresse e-mail et votre mot de passe.",
  invalid: "Adresse e-mail ou mot de passe incorrect. Vérifiez votre saisie ou réinitialisez votre mot de passe.",
  suspended: "Ce compte est suspendu : la connexion n'est pas possible pour le moment.",
  throttled: "Trop de tentatives pour ce compte. Patientez quelques minutes, puis réessayez.",
  unavailable: "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
} as const;

/** P02 : `POST /v1/auth/login`, puis jetons en cookies HttpOnly (ADR 0004). */
export async function login(_previous: LoginState, formData: FormData): Promise<LoginState> {
  const email = String(formData.get("email") ?? "").trim();
  const password = String(formData.get("password") ?? "");
  const next = safeNextPath(formData.get("suite"));

  if (!email || !password) return { error: MESSAGES.missing, email };

  let response: Response;
  try {
    response = await apiFetch("/v1/auth/login", {
      method: "POST",
      headers: browserHeaders(await headers()),
      body: JSON.stringify({ email, password, device: { type: "WEB" } }),
    });
  } catch (error) {
    if (error instanceof ApiUnavailableError) return { error: MESSAGES.unavailable, email };
    throw error;
  }

  if (!response.ok) {
    const { code } = await readApiError(response);
    if (response.status === 429) return { error: MESSAGES.throttled, email };
    if (code === "account_suspended") return { error: MESSAGES.suspended, email };
    if (response.status === 401 || response.status === 422 || code === "invalid_credentials") {
      return { error: MESSAGES.invalid, email };
    }
    return { error: MESSAGES.unavailable, email };
  }

  const body: unknown = await response.json().catch(() => null);
  if (!isLoginResponse(body)) return { error: MESSAGES.unavailable, email };

  await storeSessionTokens({
    accessToken: body.access_token,
    refreshToken: body.refresh_token,
    expiresIn: body.expires_in,
  });

  // Sans adresse de retour : accueil de l'espace (docs/web/espaces.md), ou accueil du site.
  const activeCookie = (await cookies()).get(ACTIVE_ORG_COOKIE)?.value;
  redirect(next === "/" ? ((await spaceHome(body.access_token, activeCookie)) ?? "/") : next);
}
