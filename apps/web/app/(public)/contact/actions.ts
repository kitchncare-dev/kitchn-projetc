"use server";

import { ApiUnavailableError, apiFetch } from "@/lib/api/server";

import { CONTACT_MESSAGES as MESSAGES, validateContact, type ContactState, type ContactValues } from "./validation";

/** Page « Nous contacter » : `POST /v1/contact-messages`, sans compte. */
export async function sendContactMessage(_previous: ContactState, formData: FormData): Promise<ContactState> {
  const values: ContactValues = {
    name: String(formData.get("name") ?? "").trim(),
    email: String(formData.get("email") ?? "").trim(),
    subject: String(formData.get("subject") ?? "").trim(),
    message: String(formData.get("message") ?? "").trim(),
  };
  const errors = validateContact(values);
  if (Object.keys(errors).length > 0) return { status: "error", message: "", errors, values };
  try {
    const response = await apiFetch("/v1/contact-messages", {
      method: "POST",
      body: JSON.stringify(values),
    });
    if (response.ok) return { status: "sent", message: "", errors: {}, values };
    if (response.status === 429) return { status: "error", message: MESSAGES.throttled, errors: {}, values };
    if (response.status === 422)
      return { status: "error", message: "", errors: { email: MESSAGES.email, message: MESSAGES.message }, values };
    return { status: "error", message: MESSAGES.unavailable, errors: {}, values };
  } catch (error) {
    if (error instanceof ApiUnavailableError)
      return { status: "error", message: MESSAGES.unavailable, errors: {}, values };
    throw error;
  }
}
