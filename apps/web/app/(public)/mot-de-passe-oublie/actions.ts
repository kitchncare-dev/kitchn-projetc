"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";

export type ForgotState = {
  status: "idle" | "error" | "sent";
  message: string;
  email: string;
};

const MESSAGES = {
  email: "Saisissez une adresse e-mail valide, par exemple nom@exemple.fr.",
  throttled: "Trop de demandes. Patientez quelques minutes, puis réessayez.",
  unavailable:
    "Le service ne répond pas pour le moment. Réessayez dans quelques instants.",
} as const;

/**
 * P04 : `POST /v1/auth/password-reset/request`. L'API répond de la même façon que le compte existe ou non :
 * l'écran ne dit donc jamais si l'adresse est connue.
 */
export async function requestPasswordReset(
  _previous: ForgotState,
  formData: FormData,
): Promise<ForgotState> {
  const email = String(formData.get("email") ?? "").trim();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) {
    return { status: "error", message: MESSAGES.email, email };
  }
  try {
    const response = await apiFetch("/v1/auth/password-reset/request", {
      method: "POST",
      body: JSON.stringify({ email }),
    });
    if (response.ok) return { status: "sent", message: "", email };
    if (response.status === 429)
      return { status: "error", message: MESSAGES.throttled, email };
    if (response.status === 422)
      return { status: "error", message: MESSAGES.email, email };
    return { status: "error", message: MESSAGES.unavailable, email };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return { status: "error", message: MESSAGES.unavailable, email };
    throw error;
  }
}
