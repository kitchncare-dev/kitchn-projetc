"use client";

import { useCallback, useEffect, useEffectEvent, useRef } from "react";

// Relecture périodique allégée (ADR 0027, option 1) : l'écart part de `baseMs` et s'allonge jusqu'à `maxMs` tant que
// rien ne change ; il revient au départ dès qu'un changement arrive, que la personne revient sur la page ou agit.
// Page cachée ou hors ligne : aucune requête. Une seule relecture à la fois.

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
  }: {
    enabled: boolean;
    baseMs: number;
    maxMs?: number;
    /** Relire dès l'affichage ; inutile si la page vient d'être lue. */
    immediate?: boolean;
  },
): () => void {
  const onRead = useEffectEvent(read);
  const wake = useRef<(() => void) | null>(null);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let delay = baseMs;
    let busy = false;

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
        delay = changed ? baseMs : Math.min(maxMs, delay * GROWTH);
      } catch {
        delay = Math.min(maxMs, delay * GROWTH);
      } finally {
        busy = false;
        plan();
      }
    }
    const onReturn = () => {
      delay = baseMs;
      void tick();
    };
    wake.current = () => {
      if (delay === baseMs) return;
      delay = baseMs;
      if (!busy) plan();
    };

    if (immediate) void tick();
    else plan();
    document.addEventListener("visibilitychange", onReturn);
    window.addEventListener("focus", onReturn);
    window.addEventListener("online", onReturn);
    window.addEventListener("pageshow", onReturn);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
      wake.current = null;
      document.removeEventListener("visibilitychange", onReturn);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("online", onReturn);
      window.removeEventListener("pageshow", onReturn);
    };
  }, [enabled, baseMs, maxMs, immediate]);

  /** À appeler quand la personne agit : la prochaine relecture revient à l'écart court. */
  return useCallback(() => wake.current?.(), []);
}
