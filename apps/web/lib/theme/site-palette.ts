import "server-only";

import { cacheLife, cacheTag } from "next/cache";

import { apiFetch } from "@/lib/api/server";
import { DEFAULT_PALETTE, isPaletteId, type PaletteId } from "@/lib/theme/palettes";

// Palette de tout le site, choisie par l'administration (GET /v1/appearance, public). Mise en cache : relue au plus
// une minute après un changement fait ailleurs ; tout de suite sur l'instance qui l'enregistre (updateTag).

export const APPEARANCE_TAG = "appearance";

export async function fetchSitePalette(): Promise<PaletteId> {
  "use cache";
  cacheLife("minutes");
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
