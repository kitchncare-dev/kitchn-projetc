"use client";

import { useCallback, useSyncExternalStore } from "react";

/** Moins de mouvement demandé. Contrairement au crochet de `motion`, ne crée pas d'écart entre serveur et navigateur. */
export const REDUCED_MOTION = "(prefers-reduced-motion: reduce)";

/** Suit une requête média ; `false` au rendu serveur (le téléphone d'abord). */
export function useMediaQuery(query: string): boolean {
  const subscribe = useCallback(
    (onChange: () => void) => {
      const media = window.matchMedia(query);
      media.addEventListener("change", onChange);
      return () => media.removeEventListener("change", onChange);
    },
    [query],
  );
  return useSyncExternalStore(
    subscribe,
    () => window.matchMedia(query).matches,
    () => false,
  );
}
