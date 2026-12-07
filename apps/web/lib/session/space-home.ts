import "server-only";

import { apiFetch } from "@/lib/api/server";
import { homeOf, validActiveId } from "@/lib/session/spaces";

/**
 * Accueil d'une personne connectée (docs/web/espaces.md) : l'espace de l'organisation active (cookie valable,
 * ou seule organisation), `/choisir-un-espace` s'il faut choisir, `/bienvenue` sans organisation.
 * `null` si l'API ne répond pas.
 */
export async function spaceHome(
  accessToken: string,
  activeCookie: string | undefined,
): Promise<string | null> {
  try {
    const response = await apiFetch("/v1/me/organizations?limit=100", { accessToken });
    if (!response.ok) return null;
    const { items } = (await response.json()) as { items: { id: string; type: string }[] };
    return homeOf(items, validActiveId(items, activeCookie));
  } catch {
    return null;
  }
}
