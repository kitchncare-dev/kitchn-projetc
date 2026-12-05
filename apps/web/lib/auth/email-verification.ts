"use server";

import { ApiUnavailableError, apiFetch, readApiError } from "@/lib/api/server";
import { getFreshAccessToken } from "@/lib/session/cookies";

// Vérification de l'adresse e-mail (F02, F12). Actions serveur : seules à pouvoir renouveler la session
// (écriture des cookies) avant d'appeler l'API.

export type ConfirmResult = {
  status:
    | "verified"
    | "already_verified"
    | "invalid_link"
    | "throttled"
    | "unavailable";
  /** Une session est ouverte dans ce navigateur (pour proposer un nouveau lien). */
  signedIn: boolean;
};

export type ResendResult = {
  status:
    | "sent"
    | "already_verified"
    | "session_lost"
    | "throttled"
    | "unavailable";
};

async function isVerified(accessToken: string): Promise<boolean> {
  const response = await apiFetch("/v1/me", { accessToken });
  if (!response.ok) return false;
  const me = (await response.json()) as { email_verified?: boolean };
  return me.email_verified === true;
}

/** P06 : `POST /v1/auth/email-verification/confirm`, appelé par le navigateur une fois la page affichée. */
export async function confirmEmail(token: string): Promise<ConfirmResult> {
  try {
    if (token.length >= 20 && token.length <= 200) {
      const response = await apiFetch("/v1/auth/email-verification/confirm", {
        method: "POST",
        body: JSON.stringify({ token }),
      });
      if (response.ok) return { status: "verified", signedIn: false };
      if (response.status === 429)
        return { status: "throttled", signedIn: false };
      const error = await readApiError(response);
      if (
        error.code !== "invalid_verification_token" &&
        response.status !== 422
      ) {
        return { status: "unavailable", signedIn: false };
      }
    }
    // Lien refusé : déjà utilisé (rechargement, second clic) ou expiré. Avec une session, on regarde
    // si l'adresse est en fait déjà vérifiée avant d'annoncer un lien invalide.
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return { status: "invalid_link", signedIn: false };
    if (await isVerified(accessToken))
      return { status: "already_verified", signedIn: true };
    return { status: "invalid_link", signedIn: true };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return { status: "unavailable", signedIn: false };
    throw error;
  }
}

/** Nouveau lien de vérification pour la personne connectée (`POST /v1/auth/email-verification/request`). */
export async function resendVerification(): Promise<ResendResult> {
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return { status: "session_lost" };
    const response = await apiFetch("/v1/auth/email-verification/request", {
      method: "POST",
      accessToken,
    });
    if (response.ok) return { status: "sent" };
    if (response.status === 401) return { status: "session_lost" };
    if (response.status === 429) return { status: "throttled" };
    const error = await readApiError(response);
    if (error.code === "email_already_verified")
      return { status: "already_verified" };
    return { status: "unavailable" };
  } catch (error) {
    if (error instanceof ApiUnavailableError) return { status: "unavailable" };
    throw error;
  }
}
