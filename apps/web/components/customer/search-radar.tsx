"use client";

import type { ReactNode } from "react";
import { MapPin } from "lucide-react";

// Écran de recherche d'un technicien (F14) : radar dont les ondes partent du lieu de la demande, sur l'émail du fronton. Montré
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
    <section aria-labelledby="search-title" className="flex flex-col items-center gap-5 py-2 text-center sm:flex-row sm:gap-10 sm:text-left">
      <div aria-hidden="true" className="relative flex size-40 shrink-0 items-center justify-center sm:size-48">
        {/* Repères fixes, puis ondes qui partent du lieu de la demande */}
        <span className="absolute inset-0 rounded-full border border-border" />
        <span className="absolute inset-[18%] rounded-full border border-border" />
        <span className="absolute inset-[36%] rounded-full border border-border" />
        <span className="radar-wave absolute inset-0 rounded-full border-2 border-foreground" />
        <span className="radar-wave absolute inset-0 rounded-full border-2 border-foreground [animation-delay:1s]" />
        <span className="radar-wave absolute inset-0 rounded-full border-2 border-foreground [animation-delay:2s]" />
        <span className="relative flex size-12 items-center justify-center rounded-full bg-foreground text-background">
          <MapPin className="size-6" />
        </span>
      </div>
      <div className="flex w-full max-w-md flex-col items-center gap-4 sm:items-start">
        <div className="flex flex-col gap-1.5" role="status" aria-live="polite">
          <h2 id="search-title" className="text-xl font-bold">
            Les techniciens qualifiés autour de {establishment} sont prévenus
          </h2>
          <p className="text-muted-foreground">Le premier qui accepte intervient.</p>
          {priceIncreased ? (
            <p className="text-sm text-muted-foreground">Frais de déplacement relevés : la recherche est élargie.</p>
          ) : null}
        </div>
        {progress}
        {children}
      </div>
    </section>
  );
}
