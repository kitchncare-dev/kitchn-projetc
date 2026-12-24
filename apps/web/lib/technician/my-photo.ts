import "server-only";

import { cache } from "react";

import { apiFetch } from "@/lib/api/server";
import type { SessionContext } from "@/lib/session/context";

/**
 * La personne connectée a-t-elle une photo de profil ? Elle appartient au profil technicien : sans organisation
 * technicienne, pas d'appel. Sans réponse de l'API, l'en-tête garde les initiales. Lu une fois par requête.
 */
export const hasMyPhoto = cache(async (session: SessionContext): Promise<boolean> => {
  if (!session.organizations.some((organization) => organization.type === "TECHNICIAN")) return false;
  try {
    const response = await apiFetch("/v1/me/technician-profile", { accessToken: session.accessToken });
    return response.ok && ((await response.json()) as { has_photo?: boolean }).has_photo === true;
  } catch {
    return false;
  }
});
