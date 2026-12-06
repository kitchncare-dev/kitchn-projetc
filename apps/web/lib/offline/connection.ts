"use client";

import { useSyncExternalStore } from "react";
import { useOffline as useNextOffline } from "next/offline";

// État de la connexion : Next.js (requête du framework en échec, vérifications HEAD) et navigateur
// (événements online / offline). Au chargement hors ligne, seul le navigateur le sait (Next.js part de « en ligne »).

function subscribe(listener: () => void) {
  window.addEventListener("online", listener);
  window.addEventListener("offline", listener);
  return () => {
    window.removeEventListener("online", listener);
    window.removeEventListener("offline", listener);
  };
}

export function useIsOffline(): boolean {
  const nextOffline = useNextOffline();
  const browserOffline = useSyncExternalStore(
    subscribe,
    () => !navigator.onLine,
    () => false,
  );
  return nextOffline || browserOffline;
}
