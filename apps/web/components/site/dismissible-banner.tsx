"use client";

import { useState, type ReactNode } from "react";
import { X } from "lucide-react";

/**
 * Bandeau d'une ligne qu'on peut masquer (docs/web/direction-artistique.md, règle 4) : il disparaît tout de suite,
 * `onDismiss` (action serveur) retient le choix pour `hideLabel`.
 */
export function DismissibleBanner({
  labelledBy,
  hideLabel,
  onDismiss,
  children,
}: {
  labelledBy: string;
  hideLabel: string;
  onDismiss: () => Promise<void>;
  children: ReactNode;
}) {
  const [hidden, setHidden] = useState(false);
  if (hidden) return null;
  // Une seule ligne de 44 px (audit mobile du 2026-12-18) : le bandeau ne doit pas pousser la page vers le bas.
  return (
    <section aria-labelledby={labelledBy} className="on-enamel border-b border-border bg-secondary">
      <div className="mx-auto flex w-full max-w-page items-center gap-x-3 pr-2 pl-4 sm:pr-4 sm:pl-6 lg:px-8">
        {children}
        <button
          type="button"
          aria-label={hideLabel}
          title={hideLabel}
          onClick={() => {
            setHidden(true);
            // Sans réseau, le bandeau reviendra au prochain chargement : rien d'autre à faire.
            void onDismiss().catch(() => undefined);
          }}
          className="flex size-11 shrink-0 items-center justify-center cursor-pointer rounded-md text-muted-foreground hover:text-foreground"
        >
          <X aria-hidden="true" className="size-5" />
        </button>
      </div>
    </section>
  );
}
