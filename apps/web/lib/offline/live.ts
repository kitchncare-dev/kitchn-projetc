"use client";

import { useEffect, useEffectEvent, useSyncExternalStore } from "react";

// Temps réel (ADR 0027, option 2) : un seul flux par onglet (/bff/evenements), partagé par tous les écrans. Un
// événement dit seulement ce qui a changé ; l'écran relit par ses routes habituelles. Flux coupé, refusé ou Redis
// absent : les écrans reprennent d'eux-mêmes leurs relevés (option 1). Flux ouvert : aucun relevé périodique ; tout est
// relu quand il se rouvre, toutes les 4 à 5 minutes, ce qui rattrape un événement perdu.

export type LiveType =
  | "request.changed"
  | "assignment.changed"
  | "conversation.changed"
  | "offers.changed"
  | "notifications.changed";
/** Ce qu'un écran écoute ; sans `id`, tous les objets de ce type. */
export type LiveTopic = { types: readonly LiveType[]; id?: string };
/** `null` : le flux vient d'être rouvert, un événement a pu être manqué, tout est à relire une fois. */
type Listener = (event: { type: LiveType; id?: string } | null) => void;

/** Onglet caché plus longtemps : flux fermé (il garde des instances allumées), rouvert au retour. */
const HIDDEN_GRACE_MS = 30_000;
/** Reconnexion normale (toutes les 4 à 5 min) : passé ce délai, on repasse aux relevés. */
const RECONNECT_GRACE_MS = 5_000;
/** Le serveur donne signe de vie toutes les 25 s. */
const SILENCE_MS = 60_000;
const RETRY_MIN_MS = 5_000;
const RETRY_MAX_MS = 300_000;

const statusListeners = new Set<() => void>();
const listeners = new Set<Listener>();
let live = false;
let source: EventSource | null = null;
let retryMs = RETRY_MIN_MS;
let retryTimer: number | undefined;
let graceTimer: number | undefined;
let silenceTimer: number | undefined;
let hiddenTimer: number | undefined;
let users = 0;

function setLive(next: boolean) {
  if (live === next) return;
  live = next;
  for (const listener of statusListeners) listener();
}

function emit(event: Parameters<Listener>[0]) {
  for (const listener of listeners) listener(event);
}

function close() {
  source?.close();
  source = null;
  for (const timer of [retryTimer, graceTimer, silenceTimer]) window.clearTimeout(timer);
  setLive(false);
}

function retryLater() {
  close();
  if (!users) return;
  retryTimer = window.setTimeout(open, retryMs * (0.8 + Math.random() * 0.4));
  retryMs = Math.min(RETRY_MAX_MS, retryMs * 2);
}

/** Aucun signe de vie : connexion morte sans que le navigateur le sache (changement de réseau, veille). */
function heard() {
  window.clearTimeout(silenceTimer);
  silenceTimer = window.setTimeout(() => {
    close();
    open();
  }, SILENCE_MS);
}

function open() {
  if (source || !users || document.visibilityState === "hidden" || !navigator.onLine) return;
  window.clearTimeout(retryTimer);
  const current = new EventSource("/bff/evenements");
  source = current;
  current.addEventListener("ready", () => {
    window.clearTimeout(graceTimer);
    retryMs = RETRY_MIN_MS;
    heard();
    // Premier flux : les écrans relisent en apprenant qu'il est ouvert. Flux rouvert : le leur dire.
    if (live) emit(null);
    else setLive(true);
  });
  current.addEventListener("ping", heard);
  current.addEventListener("change", (message: MessageEvent<string>) => {
    heard();
    emit(JSON.parse(message.data) as { type: LiveType; id?: string });
  });
  current.onerror = () => {
    if (source !== current) return;
    // Refusé (204, erreur) : le navigateur n'essaie plus. Coupé : il se reconnecte seul.
    if (current.readyState === EventSource.CLOSED) return retryLater();
    window.clearTimeout(graceTimer);
    graceTimer = window.setTimeout(() => setLive(false), RECONNECT_GRACE_MS);
  };
}

function onVisibility() {
  window.clearTimeout(hiddenTimer);
  if (document.visibilityState === "hidden") hiddenTimer = window.setTimeout(close, HIDDEN_GRACE_MS);
  else open();
}

/** Garde le flux ouvert tant qu'un espace connecté est affiché. */
export function useLiveConnection() {
  useEffect(() => {
    users += 1;
    open();
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("online", open);
    window.addEventListener("offline", close);
    window.addEventListener("pageshow", open);
    window.addEventListener("pagehide", close);
    return () => {
      users -= 1;
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("online", open);
      window.removeEventListener("offline", close);
      window.removeEventListener("pageshow", open);
      window.removeEventListener("pagehide", close);
      window.clearTimeout(hiddenTimer);
      if (!users) close();
    };
  }, []);
}

export function subscribeLiveStatus(listener: () => void) {
  statusListeners.add(listener);
  return () => void statusListeners.delete(listener);
}

export const isLive = () => live;

/** Le flux est ouvert : les relevés rapprochés sont inutiles. */
export function useLive(): boolean {
  return useSyncExternalStore(
    subscribeLiveStatus,
    () => live,
    () => false,
  );
}

/** Appelle `onChange` quand l'un des objets écoutés change, ou quand un événement a pu être manqué. */
export function subscribeLive({ types, id }: LiveTopic, onChange: () => void): () => void {
  const listener: Listener = (event) => {
    if (!event || (types.includes(event.type) && (!id || event.id === id))) onChange();
  };
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Tous les événements, pour le cache commun des listes. */
export function useLiveEvents(onEvent: Listener) {
  const handler = useEffectEvent(onEvent);
  useEffect(() => {
    const listener: Listener = (event) => handler(event);
    listeners.add(listener);
    return () => void listeners.delete(listener);
  }, []);
}

/** Écart d'une liste relue périodiquement ; aucun relevé flux ouvert : tout est relu à sa réouverture (4 à 5 min). */
export function useLiveInterval() {
  const active = useLive();
  return (ms: number) => (active ? (false as const) : ms);
}
