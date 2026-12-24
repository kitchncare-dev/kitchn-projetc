"use client";

import { useEffect, useState } from "react";

// Barre de progression de la vague de recherche en cours (F14) : sa durée est annoncée (« Recherche en cours ·
// 10 min ») et elle se remplit jusqu'à la fin de la vague. Pas de compte à rebours : le client n'a pas besoin du
// détail des vagues.

function ratioAt(now: number, start: number, end: number): number {
  return Math.min(1, Math.max(0, (now - start) / Math.max(end - start, 1)));
}

export function SearchProgress({ startedAt, endsAt }: { startedAt: string; endsAt: string }) {
  const start = new Date(startedAt).getTime();
  const end = new Date(endsAt).getTime();
  const minutes = Math.max(1, Math.round((end - start) / 60_000));
  // Rendu serveur : barre vide ; le navigateur place la position réelle, puis la transition la remplit.
  const [filled, setFilled] = useState<{ value: number; ms: number; at: number }>({ value: 0, ms: 0, at: 0 });

  useEffect(() => {
    const now = Date.now();
    let second = 0;
    const first = window.requestAnimationFrame(() => {
      const at = ratioAt(now, start, end);
      setFilled({ value: at, ms: 0, at });
      // Animations coupées : la barre reste à sa vraie position (la transition, écourtée, la remplirait d'un coup).
      if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
      second = window.requestAnimationFrame(() => setFilled({ value: 1, ms: Math.max(0, end - now), at }));
    });
    return () => {
      window.cancelAnimationFrame(first);
      window.cancelAnimationFrame(second);
    };
  }, [start, end]);

  return (
    <div className="flex w-full max-w-xs flex-col gap-2">
      <p className="text-sm font-medium text-muted-foreground tabular-nums">Recherche en cours · {minutes} min</p>
      <div
        role="progressbar"
        aria-label={`Recherche en cours, ${minutes} minutes`}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(filled.at * 100)}
        className="h-1.5 w-full overflow-hidden rounded-sm bg-muted"
      >
        <div
          className="h-full origin-left bg-foreground ease-linear"
          style={{
            transform: `scaleX(${filled.value})`,
            transitionProperty: "transform",
            transitionDuration: `${filled.ms}ms`,
          }}
        />
      </div>
    </div>
  );
}
