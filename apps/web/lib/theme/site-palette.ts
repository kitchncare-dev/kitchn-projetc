import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { apiFetch } from "@/lib/api/server";
import { DEFAULT_PALETTE, isPaletteId, type PaletteId } from "@/lib/theme/palettes";

// Palette de tout le site, choisie par l'administration (GET /v1/appearance, public), mise en cache. Tout de suite à
// jour sur l'instance qui l'enregistre (updateTag) ; ailleurs, relue au plus tard une minute après (voir cacheLife).

export const APPEARANCE_TAG = "appearance";

export async function fetchSitePalette(): Promise<PaletteId> {
  "use cache";
  // Relue en arrière-plan après une minute ; sans visite pendant 5 minutes (instance qui démarre, page construite
  // sans API), la visite suivante attend la palette à jour plutôt que d'afficher la valeur de la construction.
  cacheLife({ stale: 300, revalidate: 60, expire: 300 });
  cacheTag(APPEARANCE_TAG);
  try {
    const response = await apiFetch("/v1/appearance");
    if (!response.ok) return DEFAULT_PALETTE;
    const body = (await response.json()) as { palette?: unknown };
    return isPaletteId(body.palette) ? body.palette : DEFAULT_PALETTE;
  } catch {
    // API injoignable (ou absente pendant la construction) : palette par défaut, jamais d'erreur d'affichage.
    return DEFAULT_PALETTE;
  }
}
