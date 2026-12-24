"use client";

import type { Ref } from "react";

import { cn } from "@/lib/utils";

/** Indicateur d'étapes (filets) et titre de l'étape en cours, qui reçoit le focus à chaque changement. */
export function SignupSteps({
  steps,
  current,
  headingRef,
}: {
  steps: string[];
  /** Étape en cours, à partir de 1. */
  current: number;
  headingRef?: Ref<HTMLHeadingElement>;
}) {
  return (
    <div className="flex flex-col gap-3">
      <ol
        className="grid gap-2"
        style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}
        aria-label="Étapes de l'inscription"
      >
        {steps.map((title, index) => {
          const number = index + 1;
          return (
            <li key={title} aria-current={number === current ? "step" : undefined}>
              <span
                aria-hidden="true"
                className={cn(
                  "block h-1 rounded-full transition-colors duration-300",
                  number <= current ? "bg-primary" : "bg-border",
                )}
              />
              <span className="sr-only">
                Étape {number} : {title}
                {number < current ? " (terminée)" : ""}
              </span>
            </li>
          );
        })}
      </ol>
      <p className="text-sm text-muted-foreground">
        Étape {current} sur {steps.length}
      </p>
      <h2 ref={headingRef} tabIndex={-1} className="text-2xl font-semibold outline-none">
        {steps[current - 1]}
      </h2>
    </div>
  );
}
