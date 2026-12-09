"use client";

import { useRouter } from "next/navigation";
import { X } from "lucide-react";
import type { ReactNode } from "react";

/**
 * Confirmation affichée après une action et portée par l'adresse (`?envoyee=1`, `?ajoutes=2`) : la croix la retire
 * de l'adresse, elle ne revient donc pas au rechargement (règle 4).
 */
export function DismissibleConfirmation({ href, children }: { href: string; children: ReactNode }) {
  const router = useRouter();
  return (
    <div role="status" className="flex items-start gap-2 rounded-md border border-border bg-card py-3 pr-1 pl-4">
      <div className="flex min-w-0 flex-1 items-start gap-2">{children}</div>
      <button
        type="button"
        aria-label="Fermer"
        title="Fermer"
        onClick={() => router.replace(href, { scroll: false })}
        className="-my-2 flex size-11 shrink-0 items-center justify-center rounded-md text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:outline-none"
      >
        <X aria-hidden="true" className="size-5" />
      </button>
    </div>
  );
}
