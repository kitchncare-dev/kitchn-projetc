"use server";

import { ApiUnavailableError, apiFetch, readApiError } from "@/lib/api/server";
import { PASSWORD_MAX_LENGTH, PASSWORD_MIN_LENGTH } from "@/lib/auth/password";

export type ResetState = {
  status: "idle" | "error" | "invalid_link" | "done";
  /** Erreur affichée sous le champ du mot de passe. */
  message: string;
};

const MESSAGES = {
  password: `Choisissez un mot de passe de ${PASSWORD_MIN_LENGTH} à ${PASSWORD_MAX_LENGTH} caractères.`,
  throttled: "Trop de tentatives. Patientez quelques minutes, puis réessayez.",
  unavailable:
    "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
} as const;

/**
 * P05 : `POST /v1/auth/password-reset/confirm` avec le jeton reçu par e-mail. L'API ferme alors toutes
 * les sessions du compte : la personne se reconnecte avec son nouveau mot de passe.
 */
export async function confirmPasswordReset(
  _previous: ResetState,
  formData: FormData,
): Promise<ResetState> {
  const token = String(formData.get("token") ?? "");
  const password = String(formData.get("new_password") ?? "");
  if (token.length < 20 || token.length > 200)
    return { status: "invalid_link", message: "" };
  if (
    password.length < PASSWORD_MIN_LENGTH ||
    password.length > PASSWORD_MAX_LENGTH
  ) {
    return { status: "error", message: MESSAGES.password };
  }
  try {
    const response = await apiFetch("/v1/auth/password-reset/confirm", {
      method: "POST",
      body: JSON.stringify({ token, new_password: password }),
    });
    if (response.ok) return { status: "done", message: "" };
    const error = await readApiError(response);
    if (error.code === "invalid_reset_token")
      return { status: "invalid_link", message: "" };
    if (response.status === 429)
      return { status: "error", message: MESSAGES.throttled };
    if (response.status === 422) {
      const onToken = (error.errors ?? []).some(
        (item) => item.field === "token",
      );
      return onToken
        ? { status: "invalid_link", message: "" }
        : { status: "error", message: MESSAGES.password };
    }
    return { status: "error", message: MESSAGES.unavailable };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return { status: "error", message: MESSAGES.unavailable };
    throw error;
  }
}
