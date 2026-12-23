"use client";

import { useSyncExternalStore } from "react";

import { COLOR_SCHEME_EVENT, isDarkApplied, readColorScheme, type ColorScheme } from "@/lib/theme/color-scheme";

function subscribe(onChange: () => void) {
  window.addEventListener(COLOR_SCHEME_EVENT, onChange);
  return () => window.removeEventListener(COLOR_SCHEME_EVENT, onChange);
}

/** Thème appliqué (sombre ou non) ; côté serveur : clair. */
export function useDarkMode(): boolean {
  return useSyncExternalStore(subscribe, isDarkApplied, () => false);
}

/** Choix enregistré sur l'appareil (clair, sombre, automatique) ; côté serveur : automatique, le choix par défaut. */
export function useColorSchemeChoice(): ColorScheme {
  return useSyncExternalStore(subscribe, readColorScheme, () => "system");
}
