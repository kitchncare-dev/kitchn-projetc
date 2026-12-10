"use server";

import { updateTag } from "next/cache";

import { adminFailureOf } from "@/lib/admin/action-failure";
import { ApiUnavailableError, apiFetch } from "@/lib/api/server";
import { SESSION_LOST, UNAVAILABLE } from "@/lib/customer/action-failure";
import type { ActionFailure } from "@/lib/offline/outbox";
import { getFreshAccessToken } from "@/lib/session/cookies";
import { isPaletteId } from "@/lib/theme/palettes";
import { APPEARANCE_TAG } from "@/lib/theme/site-palette";

// Palette de tout le site (console, Apparence). En ligne seulement (ADR 0013) : l'API valide, versionne et audite.

export async function updateSitePalette(palette: string): Promise<{ ok: true } | ActionFailure> {
  if (!isPaletteId(palette))
    return {
      ok: false,
      kind: "rejected",
      message: "Choisissez une des palettes proposées.",
    };
  try {
    const accessToken = await getFreshAccessToken();
    if (!accessToken) return SESSION_LOST;
    const response = await apiFetch("/v1/admin/appearance", {
      method: "PUT",
      accessToken,
      body: JSON.stringify({ palette }),
    });
    if (!response.ok) return adminFailureOf(response);
    updateTag(APPEARANCE_TAG);
    return { ok: true };
  } catch (cause) {
    if (cause instanceof ApiUnavailableError) return UNAVAILABLE;
    throw cause;
  }
}
