"use client";

import { useCallback, useEffect, useEffectEvent, useRef } from "react";

import { subscribeLive, useLive, type LiveType } from "@/lib/offline/live";

// Relecture périodique allégée (ADR 0027, option 1) : l'écart part de `baseMs` et s'allonge jusqu'à `maxMs` tant que
// rien ne change ; il revient au départ dès qu'un changement arrive, que la personne revient sur la page ou agit.
// Page cachée ou hors ligne : aucune requête. Une seule relecture à la fois.
// Avec le temps réel (option 2), un écran qui dit ce qu'il écoute (`liveTypes`, `liveId`) relit à chaque événement,
// et plus du tout périodiquement ; flux coupé, il reprend ses écarts.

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
    periodic = true,
    liveTypes,
    liveId,
  }: {
    enabled: boolean;
    baseMs: number;
    maxMs?: number;
    /** Relire dès l'affichage ; inutile si la page vient d'être lue. */
    immediate?: boolean;
    /** `false` : relire seulement aux événements du flux, jamais à intervalle. */
    periodic?: boolean;
    /** Changements écoutés sur le flux temps réel (constante hors du composant) ; absent : relevé seul. */
    liveTypes?: readonly LiveType[];
    liveId?: string;
  },
): () => void {
  const onRead = useEffectEvent(read);
  const wake = useRef<(() => void) | null>(null);
  const live = useLive() && Boolean(liveTypes);

  useEffect(() => {
    if (!enabled) return;
    const controller = new AbortController();
    let timer: number | undefined;
    let delay = baseMs;
    let busy = false;
    let again = false;

    const active = () => document.visibilityState === "visible" && navigator.onLine;
    const plan = () => {
      window.clearTimeout(timer);
      if (periodic && !live && !controller.signal.aborted && active()) timer = window.setTimeout(() => void tick(), jitter(delay));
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
        // Changement annoncé pendant la relecture : elle a pu partir trop tôt
        if (again && !controller.signal.aborted) {
          again = false;
          void tick();
        } else plan();
      }
    }
    const onReturn = () => {
      if (!periodic && !live) return;
      delay = baseMs;
      void tick();
    };
    const stopLive = liveTypes
      ? subscribeLive({ types: liveTypes, id: liveId }, () => {
          if (busy) again = true;
          else void tick();
        })
      : undefined;
    wake.current = () => {
      if (delay === baseMs) return;
      delay = baseMs;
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
  }, [enabled, baseMs, maxMs, immediate, periodic, live, liveTypes, liveId]);

  /** À appeler quand la personne agit : la prochaine relecture revient à l'écart court. */
  return useCallback(() => wake.current?.(), []);
}
