"use client";

import { useSyncExternalStore } from "react";

import type { OnlineStatus } from "@/lib/technician/coverage";

// Statut en ligne partagé entre l'interrupteur de l'en-tête et les pages (T11 : accepter suppose d'être en ligne).
// La source de vérité reste l'API : ce n'est qu'une copie de sa dernière réponse.

let current: OnlineStatus | null = null;
const listeners = new Set<() => void>();

export function setOnlineSnapshot(status: OnlineStatus): void {
  current = status;
  for (const listener of listeners) listener();
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Dernier statut connu, ou `fallback` (rendu serveur, avant que l'en-tête ne l'ait fourni). */
export function useOnlineStatus(fallback: OnlineStatus | null): OnlineStatus | null {
  return useSyncExternalStore(
    subscribe,
    () => current ?? fallback,
    () => fallback,
  );
}
