"use client";

import { useEffect } from "react";

// Enregistre le service worker (public/sw.js, ADR 0013, section 4) : pages déjà vues lisibles hors ligne.
// En production seulement : en développement, il garderait des fichiers périmés.

export function ServiceWorker() {
  useEffect(() => {
    if (process.env.NODE_ENV !== "production" || !("serviceWorker" in navigator)) return;
    navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => undefined);
  }, []);
  return null;
}
