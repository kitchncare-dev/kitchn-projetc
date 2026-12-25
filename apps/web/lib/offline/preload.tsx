"use client";

import { useEffect, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";

import { isLive, subscribeLiveStatus, useLiveEvents } from "@/lib/offline/live";
import { PRELOAD_PARAM } from "@/lib/offline/preload-param";

// Suivi préchargé (ADR 0027) : les interventions en cours affichées dans une liste sont lues d'avance, une fois, puis
// de nouveau quand un événement les concerne. Sans flux temps réel, rien n'est préchargé : on ne saurait pas quand une
// copie est dépassée.

/** Une même action annonce plusieurs changements : un seul préchargement. */
const GROUP_MS = 1_000;

/** Changements connus par demande ou mission : `known` aussitôt, `shown` (celui des liens) après regroupement. */
const known = new Map<string, number>();
const shown = new Map<string, number>();
const listeners = new Set<() => void>();
let timer: number | undefined;

function bump(id: string) {
  known.set(id, (known.get(id) ?? 0) + 1);
  timer ??= window.setTimeout(() => {
    timer = undefined;
    for (const [key, value] of known) shown.set(key, value);
    for (const listener of listeners) listener();
  }, GROUP_MS);
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Compte les changements, quelle que soit la page affichée (monté une fois par espace). */
export function usePreloadVersions() {
  useLiveEvents((event) => {
    if (event?.id) bump(event.id);
  });
}

function subscribeAllowed(listener: () => void) {
  const stop = subscribeLiveStatus(listener);
  document.addEventListener("visibilitychange", listener);
  return () => {
    stop();
    document.removeEventListener("visibilitychange", listener);
  };
}

export const saveData = () =>
  (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData === true;

const allowed = () => isLive() && document.visibilityState === "visible" && !saveData();

/** Empreinte courte de ce que la liste sait de l'objet : relue différente, sa page est à précharger de nouveau. */
function digest(value: unknown): string {
  let hash = 5381;
  for (const char of JSON.stringify(value)) hash = ((hash * 33) ^ char.charCodeAt(0)) >>> 0;
  return hash.toString(36);
}

/**
 * Lien vers le suivi `path` de l'objet `id`, à étaler sur un `<Link>` : préchargé en entier s'il est à l'écran.
 * `state` : ce que la liste affiche de l'objet.
 */
export function usePreloadedLink(path: string, id: string, state: unknown, enabled = true) {
  const version = useSyncExternalStore(
    subscribe,
    () => shown.get(id) ?? 0,
    () => 0,
  );
  const ready = useSyncExternalStore(subscribeAllowed, allowed, () => false);
  return enabled && ready
    ? { href: `${path}?${PRELOAD_PARAM}=${version}-${digest(state)}`, prefetch: true as const }
    : { href: path };
}

/**
 * Dans la page de suivi. Une page préchargée retire sa version de l'adresse, et se relit si un événement est arrivé
 * depuis. En la quittant, sa copie est dépassée (messages lus, décision prise).
 */
export function PreloadedPage({ id, version }: { id: string; version: string | null }) {
  const router = useRouter();
  useEffect(() => {
    if (version !== null) {
      const url = new URL(window.location.href);
      if (url.searchParams.has(PRELOAD_PARAM)) {
        url.searchParams.delete(PRELOAD_PARAM);
        window.history.replaceState(null, "", `${url.pathname}${url.search}${url.hash}`);
      }
      if (!isLive() || Number.parseInt(version, 10) !== (known.get(id) ?? 0)) router.refresh();
    }
    return () => bump(id);
  }, [id, version, router]);
  return null;
}
