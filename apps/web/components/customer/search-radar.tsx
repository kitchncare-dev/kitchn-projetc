"use client";

import type { ReactNode } from "react";
import { MapPin } from "lucide-react";

// Écran de recherche d'un technicien (F14) : radar dont les ondes cuivre partent du lieu de la demande. Montré
// pendant le délai d'annulation de la nouvelle demande (R02), puis sur le suivi tant que la demande est diffusée
// (R03). Seul mouvement de ces écrans ; ondes coupées si `prefers-reduced-motion` (globals.css).

export function SearchRadar({
  establishment,
  progress,
  priceIncreased,
  children,
}: {
  establishment: string;
  /** Barre de progression de la vague en cours (absente pendant le délai d'annulation de R02) */
  progress?: ReactNode;
  priceIncreased: boolean;
  /** Actions sous le texte (annulation pendant le délai) */
  children?: ReactNode;
}) {
  return (
    <section aria-labelledby="search-title" className="flex flex-col items-center gap-4 text-center sm:gap-5">
      <div aria-hidden="true" className="radar relative flex aspect-square w-full max-w-44 items-center sm:max-w-64 justify-center">
        {/* Repères fixes, puis ondes qui partent du lieu de la demande */}
        <span className="absolute inset-0 rounded-full border border-border" />
        <span className="absolute inset-[18%] rounded-full border border-border" />
        <span className="absolute inset-[36%] rounded-full border border-border" />
        <span className="radar-wave absolute inset-0 rounded-full border-2 border-primary" />
        <span className="radar-wave absolute inset-0 rounded-full border-2 border-primary [animation-delay:1s]" />
        <span className="radar-wave absolute inset-0 rounded-full border-2 border-primary [animation-delay:2s]" />
        <span className="relative flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-md">
          <MapPin className="size-6" />
        </span>
      </div>
      <div className="flex max-w-prose flex-col gap-2" role="status" aria-live="polite">
        <h2 id="search-title" className="text-xl font-semibold text-balance">
          Les techniciens qualifiés autour de {establishment} sont prévenus
        </h2>
        <p className="text-muted-foreground">Le premier qui accepte intervient.</p>
        {priceIncreased ? (
          <p className="text-sm text-muted-foreground">Frais de déplacement relevés : la recherche est élargie.</p>
        ) : null}
      </div>
      {progress}
      {children}
    </section>
  );
}
