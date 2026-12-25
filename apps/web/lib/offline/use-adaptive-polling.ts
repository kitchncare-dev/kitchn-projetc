"use client";

import { useCallback, useEffect, useEffectEvent, useRef } from "react";

import { LIVE_SAFETY_MS, subscribeLive, useLive, type LiveType } from "@/lib/offline/live";

// Relecture périodique allégée (ADR 0027, option 1) : l'écart part de `baseMs` et s'allonge jusqu'à `maxMs` tant que
// rien ne change ; il revient au départ dès qu'un changement arrive, que la personne revient sur la page ou agit.
// Page cachée ou hors ligne : aucune requête. Une seule relecture à la fois.
// Avec le temps réel (option 2), un écran qui dit ce qu'il écoute (`liveTypes`, `liveId`) relit à chaque événement,
// et une fois par minute par sécurité ; flux coupé, il reprend ses écarts.

const GROWTH = 1.5;
/** Écart aléatoire de ±10 % : les écrans ouverts au même moment ne relisent pas tous en même temps. */
const jitter = (ms: number) => ms * (0.9 + Math.random() * 0.2);

export function useAdaptivePolling(
  /** Relit ; renvoie `true` si quelque chose a changé. Une erreur compte comme « rien de changé ». */
  read: (signal: AbortSignal) => Promise<boolean>,
  {
    enabled,
    baseMs,
    maxMs = baseMs,
    immediate = true,
    liveTypes,
    liveId,
  }: {
    enabled: boolean;
    baseMs: number;
    maxMs?: number;
    /** Relire dès l'affichage ; inutile si la page vient d'être lue. */
    immediate?: boolean;
    /** Changements écoutés sur le flux temps réel (constante hors du composant) ; absent : relevé seul. */
    liveTypes?: readonly LiveType[];
    liveId?: string;
  },
): () => void {
  const onRead = useEffectEvent(read);
  const wake = useRef<(() => void) | null>(null);
  const live = useLive() && Boolean(liveTypes);
  const firstMs = live ? LIVE_SAFETY_MS : baseMs;
  const lastMs = live ? LIVE_SAFETY_MS : maxMs;

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let delay = firstMs;
    let busy = false;
    let again = false;

    const active = () => document.visibilityState === "visible" && navigator.onLine;
    const plan = () => {
      window.clearTimeout(timer);
      if (!controller.signal.aborted && active()) timer = window.setTimeout(() => void tick(), jitter(delay));
    };
    async function tick() {
      if (busy || !active()) return;
      busy = true;
      window.clearTimeout(timer);
      try {
        const changed = await onRead(controller.signal);
        delay = changed ? firstMs : Math.min(lastMs, delay * GROWTH);
      } catch {
        delay = Math.min(lastMs, delay * GROWTH);
      } finally {
        busy = false;
        // Changement annoncé pendant la relecture : elle a pu partir trop tôt
        if (again && !controller.signal.aborted) {
          again = false;
          void tick();
        } else plan();
      }
    }
    const onReturn = () => {
      delay = firstMs;
      void tick();
    };
    const stopLive = liveTypes
      ? subscribeLive({ types: liveTypes, id: liveId }, () => {
          if (busy) again = true;
          else void tick();
        })
      : undefined;
    wake.current = () => {
      if (delay === firstMs) return;
      delay = firstMs;
      if (!busy) plan();
    };

    // Flux tout juste ouvert : rattraper ce qui a changé avant
    if (immediate || live) void tick();
    else plan();
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", onReturn);
    window.addEventListener("pageshow", onReturn);
    return () => {
      controller.abort();
      stopLive?.();
      window.clearTimeout(timer);
      wake.current = null;
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", onReturn);
      window.removeEventListener("pageshow", onReturn);
    };
  }, [enabled, firstMs, lastMs, immediate, live, liveTypes, liveId]);

  /** À appeler quand la personne agit : la prochaine relecture revient à l'écart court. */
  return useCallback(() => wake.current?.(), []);
}
