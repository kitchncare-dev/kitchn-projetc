"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

// Temps restant jusqu'à une échéance de l'API. À zéro, la page est relue : l'API applique le délai à la lecture
// (« à planifier », puis « expiré ») ; rien n'est déduit ici.

function remaining(deadline: number, now: number) {
  const seconds = Math.max(0, Math.ceil((deadline - now) / 1000));
  const minutes = Math.floor(seconds / 60);
  if (minutes >= 60) return `${Math.floor(minutes / 60)}\u00a0h\u00a0${String(minutes % 60).padStart(2, "0")}`;
  // Unités écrites : « 14:16 » se lisait comme une heure de la journée.
  const rest = `${seconds % 60}\u00a0s`;
  return minutes > 0 ? `${minutes}\u00a0min\u00a0${rest}` : rest;
}

export function Countdown({ deadline }: { deadline: string }) {
  const router = useRouter();
  const end = new Date(deadline).getTime();
  const [now, setNow] = useState<number | null>(null);

  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const timer = window.setInterval(tick, 1000);
    return () => window.clearInterval(timer);
  }, []);

  const over = now !== null && now >= end;
  useEffect(() => {
    if (over) router.refresh();
  }, [over, router]);

  // Avant le premier rendu dans le navigateur, l'heure du serveur n'est pas affichée (pas d'écart d'hydratation).
  return <span className="tabular-nums">{now === null ? "…" : remaining(end, now)}</span>;
}
