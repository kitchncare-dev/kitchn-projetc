import "server-only";

import { apiFetch } from "@/lib/api/server";
import { ADMIN_HOME, isPlatformUser } from "@/lib/admin/platform";
import { fetchPlatformAccess } from "@/lib/admin/platform-server";
import { WELCOME, homeOf, validActiveId } from "@/lib/session/spaces";

/**
 * Accueil d'une personne connectée (docs/web/espaces.md) : l'espace de l'organisation active (cookie valable,
 * ou seule organisation), `/choisir-un-espace` s'il faut choisir, `/bienvenue` sans organisation, sauf pour
 * l'équipe de la plateforme (rôle plateforme) : `/admin`.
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
    const home = homeOf(items, validActiveId(items, activeCookie));
    if (home === WELCOME && isPlatformUser(await fetchPlatformAccess(accessToken))) return ADMIN_HOME;
    return home;
  } catch {
    return null;
  }
}
